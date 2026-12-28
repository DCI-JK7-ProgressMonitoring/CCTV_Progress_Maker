import type { ProjectData } from '../types/project';
import { buildOverlaySvg } from './overlaySvg';
import { calcExportDims, canvasLimits } from './projectLogic';

declare global {
  interface Window {
    pdfjsLib?: {
      GlobalWorkerOptions: { workerSrc: string };
      getDocument: (params: { data: ArrayBuffer }) => {
        promise: Promise<PdfDocumentProxy>;
      };
    };
  }
}

export interface PdfDocumentProxy {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: {
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }) => { promise: Promise<void> };
  }>;
}

let pdfjsLoader: Promise<NonNullable<Window['pdfjsLib']>> | null = null;

export function loadPdfJs(): Promise<NonNullable<Window['pdfjsLib']>> {
  if (pdfjsLoader) return pdfjsLoader;
  pdfjsLoader = new Promise((resolve, reject) => {
    if (window.pdfjsLib) {
      resolve(window.pdfjsLib);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.onload = () => {
      if (!window.pdfjsLib) {
        pdfjsLoader = null;
        reject(new Error('Pembaca PDF gagal diinisialisasi.'));
        return;
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      resolve(window.pdfjsLib);
    };
    script.onerror = () => {
      pdfjsLoader = null;
      reject(new Error('Gagal memuat pembaca PDF (cek koneksi internet).'));
    };
    document.head.appendChild(script);
  });
  return pdfjsLoader;
}

export async function renderPdfPageToBlob(
  doc: PdfDocumentProxy,
  pageNumber: number,
  dpi: number
): Promise<Blob> {
  const safePage = Math.max(1, Math.min(Math.round(pageNumber) || 1, doc.numPages));
  const page = await doc.getPage(safePage);
  const targetDpi = Math.max(150, dpi || 600);
  let vp = page.getViewport({ scale: targetDpi / 72 });
  const lim = canvasLimits(vp.width, vp.height);
  if (!lim.ok) {
    const k = Math.sqrt(lim.maxArea / (vp.width * vp.height)) * 0.98;
    vp = page.getViewport({
      scale: (targetDpi / 72) * Math.min(k, 32000 / Math.max(vp.width, vp.height)),
    });
  }
  const cv = document.createElement('canvas');
  cv.width = Math.floor(vp.width);
  cv.height = Math.floor(vp.height);
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Memori browser tidak cukup untuk merender PDF.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise<Blob | null>((resolve) =>
    cv.toBlob(resolve, 'image/jpeg', 0.95)
  );
  cv.width = 0;
  cv.height = 0;
  if (!blob) throw new Error('Halaman terlalu besar untuk dirender.');
  return blob;
}

export async function setJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (
    buf[2] === 0xff &&
    buf[3] === 0xe0 &&
    buf[6] === 0x4a &&
    buf[7] === 0x46 &&
    buf[8] === 0x49 &&
    buf[9] === 0x46 &&
    buf[10] === 0
  ) {
    buf[13] = 1;
    buf[14] = (dpi >> 8) & 255;
    buf[15] = dpi & 255;
    buf[16] = (dpi >> 8) & 255;
    buf[17] = dpi & 255;
    return new Blob([buf], { type: 'image/jpeg' });
  }
  const app0 = new Uint8Array([
    0xff,
    0xe0,
    0,
    16,
    0x4a,
    0x46,
    0x49,
    0x46,
    0,
    1,
    1,
    1,
    (dpi >> 8) & 255,
    dpi & 255,
    (dpi >> 8) & 255,
    dpi & 255,
    0,
    0,
  ]);
  const out = new Uint8Array(buf.length + 18);
  out.set(buf.subarray(0, 2));
  out.set(app0, 2);
  out.set(buf.subarray(2), 20);
  return new Blob([out], { type: 'image/jpeg' });
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal merender overlay SVG.'));
    img.src = url;
  });
}

export async function exportProjectJpg(
  project: ProjectData,
  baseImg: HTMLImageElement,
  sizeKey: string,
  dpi: number,
  qualityPct: number
): Promise<Blob> {
  const dims = calcExportDims(project.imageW, project.imageH, sizeKey, dpi);
  const q = Math.min(100, Math.max(80, qualityPct || 95)) / 100;
  const cv = document.createElement('canvas');
  cv.width = dims.outW;
  cv.height = dims.outH;
  try {
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('Memori browser tidak cukup.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, dims.outW, dims.outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(baseImg, dims.dx, dims.dy, dims.dw, dims.dh);
    const svg = buildOverlaySvg(project, { outW: dims.dw, outH: dims.dh });
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const ov = await loadImageElement(svgUrl);
      ctx.drawImage(ov, dims.dx, dims.dy, dims.dw, dims.dh);
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      cv.toBlob(resolve, 'image/jpeg', q)
    );
    if (!blob) {
      throw new Error('Gagal membuat JPG (memori tidak cukup). Coba ukuran lebih kecil.');
    }
    return setJpegDpi(blob, dims.dpi);
  } finally {
    cv.width = 0;
    cv.height = 0;
  }
}

export function triggerDownload(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 4000);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(blob);
  });
}
