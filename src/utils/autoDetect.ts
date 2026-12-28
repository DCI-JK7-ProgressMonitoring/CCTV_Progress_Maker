import type { PointItem, ProjectData, StatusKey } from '../types/project';
import { cleanOcrLabel, uid } from './projectLogic';

interface DetectedPill {
  status: StatusKey;
  x: number;
  y: number;
  w: number;
  h: number;
}

const DETECT_RULES: Record<StatusKey, (r: number, g: number, b: number) => boolean> = {
  merah: (r, g, b) => r > 190 && g < 90 && b > 30 && b < 160,
  oranye: (r, g, b) => r > 200 && g >= 90 && g <= 175 && b < 60,
  kuning: (r, g, b) => r > 170 && g > 180 && b < 100 && g - b > 110,
  hijau: (r, g, b) => g > 180 && r < 170 && b < 130 && g - r > 60,
  biru: (r, g, b) => b > 170 && r < 90 && g > 90 && g < 190,
  ungu: (r, g, b) => r > 100 && r < 190 && g < 80 && b > 130,
};

interface TesseractGlobal {
  createScheduler: () => {
    addWorker: (w: unknown) => void;
    addJob: (task: string, img: HTMLCanvasElement) => Promise<{ data: { text: string } }>;
    terminate: () => Promise<void>;
  };
  createWorker: (lang: string, oem: number) => Promise<{
    setParameters: (params: Record<string, string>) => Promise<void>;
  }>;
}

declare global {
  interface Window {
    Tesseract?: TesseractGlobal;
  }
}

let tessLoader: Promise<TesseractGlobal> | null = null;
function loadTesseract(): Promise<TesseractGlobal> {
  if (tessLoader) return tessLoader;
  tessLoader = new Promise((resolve, reject) => {
    if (window.Tesseract) {
      resolve(window.Tesseract);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.onload = () => {
      if (!window.Tesseract) {
        tessLoader = null;
        reject(new Error('OCR tidak bisa dimuat'));
        return;
      }
      resolve(window.Tesseract);
    };
    script.onerror = () => {
      tessLoader = null;
      reject(new Error('OCR tidak bisa dimuat (cek koneksi internet)'));
    };
    document.head.appendChild(script);
  });
  return tessLoader;
}

function median(values: number[]): number {
  const sorted = values.slice().sort((x, y) => x - y);
  return sorted.length ? sorted[sorted.length >> 1] : 0;
}

function findColoredPills(
  im: HTMLImageElement,
  imageW: number,
  imageH: number
): { pills: DetectedPill[]; H: number } {
  const s = Math.max(1, Math.max(imageW, imageH) / 3000);
  const dw = Math.round(imageW / s);
  const dh = Math.round(imageH / s);
  const cv = document.createElement('canvas');
  cv.width = dw;
  cv.height = dh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Gagal membuat canvas deteksi.');
  ctx.drawImage(im, 0, 0, dw, dh);
  const d = ctx.getImageData(0, 0, dw, dh).data;
  cv.width = 0;
  cv.height = 0;

  const keys = Object.keys(DETECT_RULES) as StatusKey[];
  const cls = new Uint8Array(dw * dh);
  for (let i = 0, j = 0; i < cls.length; i++, j += 4) {
    const r = d[j];
    const g = d[j + 1];
    const b = d[j + 2];
    for (let k = 0; k < keys.length; k++) {
      if (DETECT_RULES[keys[k]](r, g, b)) {
        cls[i] = k + 1;
        break;
      }
    }
  }

  const GAP = 2;
  const lab = new Int32Array(dw * dh);
  const stack = new Int32Array(dw * dh);
  const blobs: Array<{
    id: number;
    status: StatusKey;
    n: number;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    w: number;
    h: number;
  }> = [];

  for (let i = 0; i < cls.length; i++) {
    if (!cls[i] || lab[i]) continue;
    const c = cls[i];
    const id = blobs.length + 1;
    let sp = 0;
    let n = 0;
    let x0 = 1e9;
    let x1 = -1;
    let y0 = 1e9;
    let y1 = -1;
    stack[sp++] = i;
    lab[i] = id;
    while (sp) {
      const p = stack[--sp];
      const x = p % dw;
      const y = (p - x) / dw;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let oy = -GAP; oy <= GAP; oy++) {
        const yy = y + oy;
        if (yy < 0 || yy >= dh) continue;
        for (let ox = -GAP; ox <= GAP; ox++) {
          const xx = x + ox;
          if (xx < 0 || xx >= dw) continue;
          const q = yy * dw + xx;
          if (cls[q] === c && !lab[q]) {
            lab[q] = id;
            stack[sp++] = q;
          }
        }
      }
    }
    blobs.push({
      id,
      status: keys[c - 1],
      n,
      x0,
      x1,
      y0,
      y1,
      w: x1 - x0 + 1,
      h: y1 - y0 + 1,
    });
  }

  const cand = blobs.filter(
    (b) =>
      b.n >= 60 &&
      b.w >= 8 &&
      b.h >= 6 &&
      b.n / (b.w * b.h) >= 0.35 &&
      b.w / b.h >= 1.05 &&
      b.w / b.h <= 3.6
  );
  const Hm = median(cand.filter((b) => b.w / b.h >= 1.2 && b.w / b.h <= 2).map((b) => b.h));
  if (!Hm) return { pills: [], H: 0 };
  const Nm = median(
    cand.filter((b) => b.h >= Hm * 0.8 && b.h <= Hm * 1.25 && b.w / b.h <= 2).map((b) => b.n)
  );
  const pills: DetectedPill[] = [];
  for (const b of cand) {
    if (b.h < Hm * 0.65 || b.h > Hm * 1.6) continue;
    const wide = b.w / b.h > 2.15;
    if (!wide && b.n > Nm * 1.6) continue;
    const parts = wide ? Math.max(2, Math.round(b.w / (Hm * 1.6))) : 1;
    const sw = b.w / parts;
    for (let k = 0; k < parts; k++) {
      const xa = Math.round(b.x0 + k * sw);
      const xb = Math.round(b.x0 + (k + 1) * sw) - 1;
      let ya = 1e9;
      let yb = -1;
      for (let y = b.y0; y <= b.y1; y++) {
        for (let x = xa; x <= xb; x++) {
          if (lab[y * dw + x] === b.id) {
            if (y < ya) ya = y;
            if (y > yb) yb = y;
          }
        }
      }
      if (yb < 0) continue;
      if (parts > 1) ya = Math.max(ya, yb - Math.round(Hm * 1.05));
      pills.push({
        status: b.status,
        x: xa * s,
        y: ya * s,
        w: (xb - xa + 1) * s,
        h: (yb - ya + 1) * s,
      });
    }
  }
  return { pills, H: Hm * s };
}

function cropPillForOcr(
  im: HTMLImageElement,
  p: DetectedPill,
  imageW: number,
  imageH: number
): HTMLCanvasElement {
  const k = Math.min(1, 180 / p.h);
  const sx = Math.max(0, p.x);
  const sy = Math.max(0, p.y);
  const sw = Math.min(imageW - sx, p.w);
  const sh = Math.min(imageH - sy, p.h);
  const w = Math.max(1, Math.round(sw * k));
  const h = Math.max(1, Math.round(sh * k));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return cv;
  ctx.drawImage(im, sx, sy, sw, sh, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let fr = 0;
  let fg = 0;
  let fb = 0;
  let fn = 0;
  for (let j = 0; j < d.length; j += 4) {
    const mx = Math.max(d[j], d[j + 1], d[j + 2]);
    const mn = Math.min(d[j], d[j + 1], d[j + 2]);
    if (mx - mn > 80) {
      fr += d[j];
      fg += d[j + 1];
      fb += d[j + 2];
      fn++;
    }
  }
  const fs = fn ? (fr + fg + fb) / fn : 400;
  const dark = new Uint8Array(w * h);
  const white = new Uint8Array(w * h);
  let nd = 0;
  let nw = 0;
  const cx = w / 2;
  const cy = h / 2;
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    const r = d[j];
    const g = d[j + 1];
    const b = d[j + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const x = i % w;
    const y = (i - x) / w;
    const R0 = h * 0.47;
    const ddx = Math.max(0, Math.abs(x - cx) - Math.max(0, w / 2 - h / 2));
    if (ddx * ddx + (y - cy) * (y - cy) > R0 * R0) continue;
    if (r + g + b < fs * 0.62 && mx - mn > 45) {
      dark[i] = 1;
      nd++;
    }
    if (mn > 200) {
      white[i] = 1;
      nw++;
    }
  }
  const m = nw > nd ? white : dark;
  const lab = new Int32Array(w * h);
  const keep = new Uint8Array(w * h);
  const st = new Int32Array(w * h);
  let id = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue;
    id++;
    let sp = 0;
    let y0 = 1e9;
    let y1 = -1;
    const px: number[] = [];
    st[sp++] = i;
    lab[i] = id;
    while (sp) {
      const idx = st[--sp];
      const x = idx % w;
      const y = (idx - x) / w;
      px.push(idx);
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && m[idx - 1] && !lab[idx - 1]) {
        lab[idx - 1] = id;
        st[sp++] = idx - 1;
      }
      if (x < w - 1 && m[idx + 1] && !lab[idx + 1]) {
        lab[idx + 1] = id;
        st[sp++] = idx + 1;
      }
      if (y > 0 && m[idx - w] && !lab[idx - w]) {
        lab[idx - w] = id;
        st[sp++] = idx - w;
      }
      if (y < h - 1 && m[idx + w] && !lab[idx + w]) {
        lab[idx + w] = id;
        st[sp++] = idx + w;
      }
    }
    const hh = y1 - y0 + 1;
    if (hh > h * 0.28 || (hh > h * 0.04 && hh < h * 0.16 && px.length > h * 0.6)) {
      px.forEach((pix) => {
        keep[pix] = 1;
      });
    }
  }
  const P2 = 40;
  const out = document.createElement('canvas');
  out.width = w + P2 * 2;
  out.height = h + P2 * 2;
  const oc = out.getContext('2d');
  if (oc) {
    oc.fillStyle = '#fff';
    oc.fillRect(0, 0, out.width, out.height);
    const od = oc.getImageData(P2, P2, w, h);
    for (let i = 0; i < w * h; i++) {
      const v = keep[i] ? 0 : 255;
      od.data[i * 4] = v;
      od.data[i * 4 + 1] = v;
      od.data[i * 4 + 2] = v;
      od.data[i * 4 + 3] = 255;
    }
    oc.putImageData(od, P2, P2);
  }
  cv.width = 0;
  cv.height = 0;
  return out;
}

export interface AutoDetectResult {
  nextProject: ProjectData;
  detected: number;
  added: number;
  updated: number;
  unread: number;
  ocrWarning?: string;
}

export async function runAutoDetect(
  project: ProjectData,
  baseImg: HTMLImageElement,
  onProgress: (msg: string) => void
): Promise<AutoDetectResult> {
  onProgress('Mencari penanda berwarna di layout…');
  await new Promise((r) => setTimeout(r, 30));
  const { pills, H } = findColoredPills(baseImg, project.imageW, project.imageH);
  if (!pills.length) {
    return { nextProject: project, detected: 0, added: 0, updated: 0, unread: 0 };
  }

  let texts = pills.map(() => '');
  let ocrWarning: string | undefined;
  try {
    onProgress('Memuat pembaca OCR…');
    const T = await loadTesseract();
    const sched = T.createScheduler();
    const workerCount = Math.min(3, navigator.hardwareConcurrency || 2);
    for (let i = 0; i < workerCount; i++) {
      const wk = await T.createWorker('eng', 1);
      await wk.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789',
        tessedit_pageseg_mode: '7',
      });
      sched.addWorker(wk);
    }
    let done = 0;
    texts = await Promise.all(
      pills.map((p) =>
        sched
          .addJob('recognize', cropPillForOcr(baseImg, p, project.imageW, project.imageH))
          .then((r) => {
            done++;
            onProgress(`Membaca label ${done} / ${pills.length}…`);
            return r.data.text.trim();
          })
      )
    );
    await sched.terminate();
  } catch (err) {
    ocrWarning =
      err instanceof Error ? err.message : 'OCR tidak tersedia. Titik diberi label "?".';
  }

  const parsed = texts.map(cleanOcrLabel);
  const pc: Record<string, number> = {};
  parsed.forEach((x) => {
    if (x?.prefix) pc[x.prefix] = (pc[x.prefix] || 0) + 1;
  });
  const mainPrefix =
    Object.keys(pc).sort((a, b) => pc[b] - pc[a])[0] || project.prefix.replace(/-$/, '');

  const isFirst = !project.points.length;
  const nextMarker = isFirst
    ? { h: Math.round(H * 1.03), font: Math.round(H * 1.03 * 0.62) }
    : project.marker;
  const nextCableWidth = isFirst
    ? Math.max(2, Math.round(nextMarker.h * 0.15))
    : project.cableWidth;
  const nextPrefix = isFirst ? `${mainPrefix}-` : project.prefix;

  const points: PointItem[] = project.points.map((p) => ({ ...p }));
  let added = 0;
  let updated = 0;
  let unread = 0;
  const seen: Record<string, number> = {};

  pills.forEach((p, i) => {
    const cx = Math.round(p.x + p.w / 2);
    const cy = Math.round(p.y + p.h / 2);
    const x = parsed[i];
    let label: string;
    if (x) label = `${x.prefix || mainPrefix}-${x.num}`;
    else label = `?${++unread}`;
    while (seen[label]) label = `${label}?`;
    seen[label] = 1;
    const ex = points.find((q) => Math.hypot(q.x - cx, q.y - cy) < H * 0.6);
    if (ex) {
      if (ex.status !== p.status) {
        ex.status = p.status;
        updated++;
      }
    } else {
      points.push({ id: uid(), label, x: cx, y: cy, status: p.status, note: '' });
      added++;
    }
  });

  return {
    nextProject: {
      ...project,
      marker: nextMarker,
      cableWidth: nextCableWidth,
      prefix: nextPrefix,
      points,
    },
    detected: pills.length,
    added,
    updated,
    unread,
    ocrWarning,
  };
}
