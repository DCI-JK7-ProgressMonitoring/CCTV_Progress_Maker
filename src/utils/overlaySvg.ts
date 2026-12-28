import type { PointItem, ProjectData, Selection, StatusKey } from '../types/project';
import {
  STATUSES,
  STATUS_COLORS,
  STATUS_NAMES,
  STATUS_TEXT_COLORS,
  counts,
  cumCounts,
  escapeXml,
  rowVals,
  todayFormattedId,
} from './projectLogic';

export const OVERLAY_FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

export function measureTextWidth(text: string, fontSize: number, bold = true): number {
  const ctx = getMeasureCtx();
  if (!ctx) return text.length * fontSize * 0.6;
  ctx.font = `${bold ? 'bold ' : ''}${fontSize}px ${OVERLAY_FONT}`;
  return ctx.measureText(text).width;
}

export function markerBox(p: Pick<PointItem, 'label'>, project: Pick<ProjectData, 'marker'>) {
  const h = project.marker.h;
  const f = project.marker.font;
  const w = Math.max(h * 1.5, measureTextWidth(p.label, f, true) + h * 0.45);
  return { w, h };
}

export interface SummaryMetrics {
  u: number;
  c: Record<StatusKey, number>;
  cum: Record<StatusKey, number>;
  n: number;
  W: number;
  H: number;
  rowH: number;
}

export function getSummaryBoxMetrics(project: ProjectData): SummaryMetrics {
  const u = project.marker.h * project.summary.scale;
  const c = counts(project.points);
  const cum = cumCounts(c);
  const n = project.points.length || 1;
  const maxLegW = Math.max(
    ...STATUSES.map((k) => measureTextWidth(`: ${project.legend[k]}`, u * 0.48, false)),
    u * 9.5
  );
  const subW = measureTextWidth(
    `Update: ${todayFormattedId()} · Total ${project.points.length} titik`,
    u * 0.408,
    false
  );
  const W = Math.max(u * 18.5, u * 4.45 + maxLegW + u * 6.0, u * 0.4 + subW + u * 6.2);
  const rowH = u * 0.95;
  const H = rowH * (STATUSES.length + 3.5);
  return { u, c, cum, n, W, H, rowH };
}

export interface OverlayRenderOptions {
  interactive?: boolean;
  selection?: Selection | null;
  draftCable?: [number, number][] | null;
  hoverPt?: [number, number] | null;
  brush?: StatusKey;
  viewZoom?: number;
  outW?: number;
  outH?: number;
}

export function buildOverlayInnerSvg(project: ProjectData, opts: OverlayRenderOptions = {}): string {
  const interactive = !!opts.interactive;
  const sel = opts.selection ?? null;
  const viewZ = opts.viewZoom ?? 1;
  const cw = project.cableWidth;
  let s = '';

  for (const c of project.cables) {
    const pts = c.pts.map((q) => q.join(',')).join(' ');
    const isSel = interactive && sel?.type === 'cable' && sel.id === c.id;
    if (isSel) {
      s += `<polyline points="${pts}" fill="none" stroke="#2563eb" stroke-width="${cw * 2.2}" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>`;
    }
    s += `<polyline points="${pts}" fill="none" stroke="#000" stroke-width="${cw * 1.35}" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>`;
    s += `<polyline points="${pts}" fill="none" stroke="${STATUS_COLORS[c.status] || '#999'}" stroke-width="${cw}" stroke-linecap="round" stroke-linejoin="round"${c.status === 'merah' ? ` stroke-dasharray="${cw * 3} ${cw * 1.6}"` : ''}/>`;
    if (interactive) {
      s += `<polyline data-type="cable" data-id="${escapeXml(c.id)}" points="${pts}" fill="none" stroke="transparent" stroke-width="${Math.max(cw * 3, 12 / viewZ)}" stroke-linecap="round" style="cursor:pointer"/>`;
    }
  }

  if (interactive && opts.draftCable && opts.draftCable.length) {
    const pts = opts.draftCable
      .concat(opts.hoverPt ? [opts.hoverPt] : [])
      .map((q) => q.join(','))
      .join(' ');
    const brushColor = STATUS_COLORS[opts.brush || 'hijau'];
    s += `<polyline points="${pts}" fill="none" stroke="${brushColor}" stroke-width="${cw}" stroke-dasharray="${cw * 2} ${cw}" opacity=".9"/>`;
    for (const q of opts.draftCable) {
      s += `<circle cx="${q[0]}" cy="${q[1]}" r="${cw}" fill="#2563eb"/>`;
    }
  }

  const f = project.marker.font;
  for (const p of project.points) {
    const b = markerBox(p, project);
    const x = p.x - b.w / 2;
    const y = p.y - b.h / 2;
    const isSel = interactive && sel?.type === 'point' && sel.id === p.id;
    s += `<g${interactive ? ` data-type="point" data-id="${escapeXml(p.id)}" style="cursor:pointer"` : ''}>`;
    if (isSel) {
      s += `<rect x="${x - b.h * 0.18}" y="${y - b.h * 0.18}" width="${b.w + b.h * 0.36}" height="${b.h * 1.36}" rx="${b.h * 0.68}" fill="none" stroke="#2563eb" stroke-width="${b.h * 0.12}"/>`;
    }
    s += `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="${b.h / 2}" fill="${STATUS_COLORS[p.status] || '#999'}" stroke="#222" stroke-width="${b.h * 0.03}"/>`;
    s += `<text x="${p.x}" y="${p.y}" dy=".35em" text-anchor="middle" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${f}" fill="${STATUS_TEXT_COLORS[p.status] || '#000'}">${escapeXml(p.label)}</text></g>`;
  }

  if (project.summary.show && project.points.length) {
    const { u, c, cum, n, W: bw, H: bh, rowH } = getSummaryBoxMetrics(project);
    const x = project.summary.x;
    const y = project.summary.y;
    const fs = u * 0.48;
    let g = `<g${interactive ? ' data-type="summary" style="cursor:move"' : ''}>`;
    g += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="#fff" stroke="#000" stroke-width="${u * 0.04}"/>`;
    g += `<text x="${x + u * 0.4}" y="${y + rowH * 0.95}" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${u * 0.6}">${escapeXml(project.title)}</text>`;
    g += `<text x="${x + u * 0.4}" y="${y + rowH * 1.75}" font-family='${OVERLAY_FONT}' font-size="${fs * 0.85}" fill="#333">Update: ${escapeXml(todayFormattedId())} · Total ${project.points.length} titik</text>`;
    g += `<text x="${x + bw - u * 3.9}" y="${y + rowH * 1.95}" text-anchor="end" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${fs * 0.76}" fill="#555">Selesai</text>`;
    g += `<text x="${x + bw - u * 2.0}" y="${y + rowH * 1.95}" text-anchor="end" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${fs * 0.76}" fill="#555">Sisa</text>`;
    g += `<text x="${x + bw - u * 0.4}" y="${y + rowH * 1.95}" text-anchor="end" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${fs * 0.76}" fill="#555">%</text>`;

    STATUSES.forEach((k, i) => {
      const yy = y + rowH * (2.3 + i);
      const isM = k === 'merah';
      const v = rowVals(k, project, c, cum);
      const done = isM
        ? '–'
        : project.manual[k]?.t != null
        ? `${v.done}/${v.target}`
        : String(v.done);
      const rem = String(v.rem);
      g += `<rect x="${x + u * 0.4}" y="${yy + rowH * 0.12}" width="${u * 1.3}" height="${rowH * 0.7}" rx="${rowH * 0.35}" fill="${STATUS_COLORS[k]}" stroke="#222" stroke-width="${u * 0.03}"/>`;
      g += `<text x="${x + u * 2}" y="${yy + rowH * 0.62}" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${fs}">${STATUS_NAMES[k]}</text>`;
      g += `<text x="${x + u * 4.45}" y="${yy + rowH * 0.62}" font-family='${OVERLAY_FONT}' font-size="${fs}">: ${escapeXml(project.legend[k])}</text>`;
      g += `<text x="${x + bw - u * 3.9}" y="${yy + rowH * 0.62}" text-anchor="end" font-family='${OVERLAY_FONT}'${isM ? ' fill="#444"' : ' font-weight="bold"'} font-size="${fs}">${done}</text>`;
      g += `<text x="${x + bw - u * 2.0}" y="${yy + rowH * 0.62}" text-anchor="end" font-family='${OVERLAY_FONT}'${isM ? ' font-weight="bold"' : ' fill="#444"'} font-size="${fs}">${rem}</text>`;
      g += `<text x="${x + bw - u * 0.4}" y="${yy + rowH * 0.62}" text-anchor="end" font-family='${OVERLAY_FONT}' font-weight="bold" font-size="${fs}">${v.pct.toFixed(0)}%</text>`;
    });

    const yb = y + rowH * (STATUSES.length + 2.55);
    const bx = x + u * 0.4;
    const bw2 = bw - u * 0.8;
    const bh2 = rowH * 0.45;
    let cx = bx;
    for (const k of STATUSES) {
      const w = (bw2 * c[k]) / n;
      if (w > 0) {
        g += `<rect x="${cx}" y="${yb}" width="${w}" height="${bh2}" fill="${STATUS_COLORS[k]}"/>`;
      }
      cx += w;
    }
    g += `<rect x="${bx}" y="${yb}" width="${bw2}" height="${bh2}" fill="none" stroke="#222" stroke-width="${u * 0.03}"/>`;
    g += '</g>';
    s += g;
  }

  return s;
}

export function buildOverlaySvg(project: ProjectData, opts: OverlayRenderOptions = {}): string {
  const W = project.imageW;
  const H = project.imageH;
  const size = opts.outW ? `width="${opts.outW}" height="${opts.outH}"` : `width="${W}" height="${H}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${W} ${H}">${buildOverlayInnerSvg(project, opts)}</svg>`;
}
