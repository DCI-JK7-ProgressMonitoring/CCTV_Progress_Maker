import type {
  ManualOverride,
  PointItem,
  ProjectData,
  StatusKey,
} from '../types/project';

export const STATUSES: StatusKey[] = [
  'biru',
  'ungu',
  'oranye',
  'hijau',
  'kuning',
  'merah',
];

export const STATUS_SHORTCUT_KEYS: Record<string, StatusKey> = {
  '1': 'hijau',
  '2': 'kuning',
  '3': 'merah',
  '4': 'ungu',
  '5': 'biru',
  '6': 'oranye',
};

export const STATUS_KEY_LABELS: Record<StatusKey, string> = {
  hijau: '1',
  kuning: '2',
  merah: '3',
  ungu: '4',
  biru: '5',
  oranye: '6',
};

export const DEFAULT_LEGEND: Record<StatusKey, string> = {
  biru: 'Kamera Terpasang',
  ungu: 'Bracket Terpasang',
  oranye: 'Holesaw Trunking',
  hijau: 'Done Piping & Pulling Cable',
  kuning: 'Done Piping',
  merah: 'Not Progress',
};

export const STATUS_COLORS: Record<StatusKey, string> = {
  biru: '#1e88e5',
  ungu: '#8e24aa',
  oranye: '#ff8000',
  hijau: '#33e133',
  kuning: '#e3f000',
  merah: '#ee1256',
};

export const STATUS_TEXT_COLORS: Record<StatusKey, string> = {
  biru: '#ffffff',
  ungu: '#ffffff',
  oranye: '#000000',
  hijau: '#000000',
  kuning: '#000000',
  merah: '#ffffff',
};

export const STATUS_NAMES: Record<StatusKey, string> = {
  biru: 'BIRU',
  ungu: 'UNGU',
  oranye: 'ORANYE',
  hijau: 'HIJAU',
  kuning: 'KUNING',
  merah: 'MERAH',
};

export const PAPERS: Record<string, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
};

export function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

export function escapeXml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

export function normLegend(
  legend?: Partial<Record<StatusKey, string>>
): Record<StatusKey, string> {
  const merged: Record<StatusKey, string> = {
    ...DEFAULT_LEGEND,
    ...(legend || {}),
  };
  if (merged.biru === 'Kamera & Bracket Terpasang') {
    merged.biru = DEFAULT_LEGEND.biru;
  }
  return merged;
}

export function defaultProject(): ProjectData {
  return {
    version: 1,
    title: 'REKAP PROGRESS CCTV',
    imageName: '',
    imageW: 0,
    imageH: 0,
    prefix: 'D-',
    marker: { h: 160, font: 100 },
    cableWidth: 24,
    legend: { ...DEFAULT_LEGEND },
    summary: { show: true, x: 0, y: 0, scale: 1 },
    manual: {},
    points: [],
    cables: [],
  };
}

export function mergeProject(raw: Partial<ProjectData> & Record<string, unknown>): ProjectData {
  const base = defaultProject();
  const np: ProjectData = {
    ...base,
    ...raw,
    marker: { ...base.marker, ...(raw.marker || {}) },
    legend: normLegend(raw.legend),
    summary: { ...base.summary, ...(raw.summary || {}) },
    manual: { ...(raw.manual || {}) },
    points: Array.isArray(raw.points) ? raw.points : [],
    cables: Array.isArray(raw.cables) ? raw.cables : [],
  };
  return np;
}

export function getSheetName(p: Pick<ProjectData, 'sheetName' | 'imageName'>): string {
  return p.sheetName?.trim() || (p.imageName || 'Layout Baru').replace(/\.[^.]+$/, '');
}

export function sanitizeBaseName(name: string): string {
  return (name || 'layout').replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '_').trim() || 'layout';
}

export function counts(points: PointItem[]): Record<StatusKey, number> {
  const c: Record<StatusKey, number> = {
    biru: 0,
    ungu: 0,
    oranye: 0,
    hijau: 0,
    kuning: 0,
    merah: 0,
  };
  for (const p of points) {
    if (c[p.status] !== undefined) c[p.status]++;
  }
  return c;
}

export function cumCounts(c: Record<StatusKey, number>): Record<StatusKey, number> {
  const biru = c.biru;
  const ungu = biru + c.ungu;
  const oranye = ungu + c.oranye;
  const hijau = oranye + c.hijau;
  const kuning = hijau + c.kuning;
  return { biru, ungu, oranye, hijau, kuning, merah: c.merah };
}

export interface RowValuation {
  target: number;
  done: number;
  rem: number;
  pct: number;
  manual: boolean;
}

export function rowVals(
  k: StatusKey,
  project: Pick<ProjectData, 'points' | 'manual'>,
  c: Record<StatusKey, number> = counts(project.points),
  cum: Record<StatusKey, number> = cumCounts(c)
): RowValuation {
  const m: ManualOverride = project.manual?.[k] || {};
  const n = project.points.length;
  const isM = k === 'merah';
  const target = m.t ?? n;
  const auto = isM ? c.merah : cum[k];
  const done = Math.max(0, auto + (m.a || 0));
  return {
    target,
    done,
    rem: isM ? done : Math.max(0, target - done),
    pct: target ? (done / target) * 100 : 0,
    manual: m.t != null || !!m.a,
  };
}

export function applyManualOverride(
  project: ProjectData,
  k: StatusKey,
  field: 't' | 'd',
  rawValue: string
): ProjectData {
  const m: ManualOverride = { ...(project.manual?.[k] || {}) };
  const c = counts(project.points);
  const auto = k === 'merah' ? c.merah : cumCounts(c)[k];
  const empty = String(rawValue).trim() === '';
  const num = Math.max(0, Math.round(Number(rawValue)) || 0);
  delete m.d;
  if (field === 'd') {
    if (empty || num === auto) delete m.a;
    else m.a = num - auto;
  } else {
    if (empty) delete m.t;
    else m.t = num;
  }
  const nextManual = { ...project.manual, [k]: m };
  if (m.t == null && !m.a) {
    delete nextManual[k];
  }
  return { ...project, manual: nextManual };
}

export function nextLabel(project: Pick<ProjectData, 'prefix' | 'points'>): string {
  let max = 0;
  const escaped = project.prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}(\\d+)$`);
  let pad = 2;
  for (const p of project.points) {
    const m = p.label.match(re);
    if (m) {
      max = Math.max(max, Number(m[1]));
      pad = Math.max(pad, m[1].length);
    }
  }
  return project.prefix + String(max + 1).padStart(pad, '0');
}

export function sortKey(label: string): [string, number] {
  const m = label.match(/^(.*?)(\d+)$/);
  return m ? [m[1], Number(m[2])] : [label, 0];
}

export function filterAndSortPoints(
  points: PointItem[],
  query: string,
  statusFilter: StatusKey | ''
): PointItem[] {
  const q = query.trim().toLowerCase();
  return points
    .filter((p) => (!q || p.label.toLowerCase().includes(q)) && (!statusFilter || p.status === statusFilter))
    .sort((a, b) => {
      const x = sortKey(a.label);
      const y = sortKey(b.label);
      if (x[0] < y[0]) return -1;
      if (x[0] > y[0]) return 1;
      return x[1] - y[1];
    });
}

export function sizeBase(imageW: number, imageH: number): number {
  return Math.max(imageW, imageH) / 72 || 40;
}

export function fontRatio(marker: { h: number; font: number }): number {
  return marker.font / marker.h || 0.62;
}

export function scaleMarkerH(
  marker: { h: number; font: number },
  nextH: number
): { h: number; font: number } {
  const r = fontRatio(marker);
  const h = Math.max(4, Math.round(nextH));
  return { h, font: Math.max(3, Math.round(h * r)) };
}

export function canvasLimits(w: number, h: number): { ok: boolean; maxArea: number } {
  const maxSide = 32767;
  const maxArea = 268435456;
  return { ok: w <= maxSide && h <= maxSide && w * h <= maxArea, maxArea };
}

export interface ExportDimensions {
  outW: number;
  outH: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  dpi: number;
  mm: [number, number];
  k?: number;
}

export function calcExportDims(
  imageW: number,
  imageH: number,
  sizeKey: string,
  rawDpi: number
): ExportDimensions {
  const dpi = Math.max(150, Number(rawDpi) || 600);
  const landscape = imageW >= imageH;
  if (sizeKey === 'orig' || !PAPERS[sizeKey]) {
    return {
      outW: imageW,
      outH: imageH,
      dx: 0,
      dy: 0,
      dw: imageW,
      dh: imageH,
      dpi,
      mm: [(imageW / dpi) * 25.4, (imageH / dpi) * 25.4],
    };
  }
  let [a, b] = PAPERS[sizeKey];
  if (!landscape) [a, b] = [b, a];
  const outW = Math.round((a / 25.4) * dpi);
  const outH = Math.round((b / 25.4) * dpi);
  const k = Math.min(outW / imageW, outH / imageH);
  const dw = Math.round(imageW * k);
  const dh = Math.round(imageH * k);
  return {
    outW,
    outH,
    dx: Math.round((outW - dw) / 2),
    dy: Math.round((outH - dh) / 2),
    dw,
    dh,
    dpi,
    mm: [a, b],
    k,
  };
}

export function buildCsvContent(project: ProjectData): string {
  const rows: (string | number)[][] = [
    ['No', 'Label', 'Status', 'Keterangan status', 'Catatan', 'X', 'Y'],
  ];
  const pts = filterAndSortPoints(project.points, '', '');
  pts.forEach((p, i) =>
    rows.push([
      i + 1,
      p.label,
      STATUS_NAMES[p.status] || p.status,
      project.legend[p.status] || '',
      p.note || '',
      Math.round(p.x),
      Math.round(p.y),
    ])
  );
  if (project.cables.length) {
    rows.push([]);
    rows.push([
      'No',
      'Jalur kabel',
      'Status',
      'Keterangan status',
      'Catatan',
      'Jumlah titik belok',
      '',
    ]);
    project.cables.forEach((c, i) =>
      rows.push([
        i + 1,
        c.label,
        STATUS_NAMES[c.status] || c.status,
        project.legend[c.status] || '',
        c.note || '',
        c.pts.length,
        '',
      ])
    );
  }
  const c = counts(project.points);
  const cum = cumCounts(c);
  rows.push([]);
  rows.push([
    '',
    'STATUS / JENIS PEKERJAAN',
    'Target',
    'Selesai',
    'Sisa',
    'Progress %',
    'Jumlah penanda warna',
  ]);
  STATUSES.forEach((k) => {
    const v = rowVals(k, project, c, cum);
    rows.push([
      '',
      `${STATUS_NAMES[k]} - ${project.legend[k]}`,
      v.target,
      k === 'merah' ? '-' : v.done,
      v.rem,
      `${v.pct.toFixed(1)}%`,
      c[k],
    ]);
  });
  rows.push(['', 'TOTAL TITIK', project.points.length]);
  return (
    'sep=;\r\n' +
    rows
      .map((r) =>
        r
          .map((v) => {
            const s = String(v ?? '');
            return /[\r;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(';')
      )
      .join('\r\n')
  );
}

export function cleanOcrLabel(raw: string): { prefix: string | null; num: string } | null {
  const t = (raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  let m = t.match(/^([A-Z]{1,3})-?(\d{1,4})$/);
  if (m) return { prefix: m[1], num: m[2] };
  m = t.match(/^[0-9]?-(\d{1,4})$/);
  if (m) return { prefix: null, num: m[1] };
  return null;
}

export function todayFormattedId(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatTimeId(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function formatShortDateId(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}
