import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Upload } from 'lucide-react';
import type { ProjectData, Selection, StatusKey, ToolKey } from '../types/project';
import { buildOverlayInnerSvg } from '../utils/overlaySvg';
import { STATUS_NAMES } from '../utils/projectLogic';

export interface ViewState {
  z: number;
  tx: number;
  ty: number;
}

export interface CanvasViewportHandle {
  fit: () => void;
  zoomAtCenter: (factor: number) => void;
  zoomToPoint: (x: number, y: number) => void;
  getBaseImage: () => HTMLImageElement | null;
}

interface CanvasViewportProps {
  project: ProjectData;
  imageUrl: string | null;
  tool: ToolKey;
  brush: StatusKey;
  selection: Selection | null;
  draftCable: [number, number][] | null;
  onSelect: (sel: Selection | null) => void;
  onApplyStatus: (target: Selection) => void;
  onAddPoint: (x: number, y: number) => void;
  onDraftCablePoint: (x: number, y: number) => void;
  onFinishCable: () => void;
  onDeleteItem: (target: Selection) => void;
  onBeginDragCommit: () => void;
  onMovePoint: (id: string, x: number, y: number) => void;
  onMoveSummary: (x: number, y: number) => void;
  onEndDrag: () => void;
  onDropFile: (file: File) => void;
  onOpenLayoutClick: () => void;
  onOpenJsonClick: () => void;
}

interface MipLevel {
  k: number;
  bmp: ImageBitmap;
}

const TOOL_HINTS: Record<ToolKey, (brush: StatusKey) => string> = {
  status: (b) =>
    `Klik titik/kabel untuk status ${STATUS_NAMES[b]} (1 hijau · 2 kuning · 3 merah · 4 ungu · 5 biru · 6 oranye)`,
  select: () => 'Klik untuk memilih, seret titik atau kotak rekap untuk memindahkan',
  add: () => 'Klik pada layout untuk menambah titik CCTV baru',
  cable: () => 'Klik beberapa titik jalur kabel · klik ganda atau Enter untuk selesai · Esc batal',
  delete: () => 'Klik titik atau jalur kabel untuk menghapus',
};

export const CanvasViewport = React.forwardRef<CanvasViewportHandle, CanvasViewportProps>(
  function CanvasViewport(props, ref) {
    const {
      project,
      imageUrl,
      tool,
      brush,
      selection,
      draftCable,
      onSelect,
      onApplyStatus,
      onAddPoint,
      onDraftCablePoint,
      onFinishCable,
      onDeleteItem,
      onBeginDragCommit,
      onMovePoint,
      onMoveSummary,
      onEndDrag,
      onDropFile,
      onOpenLayoutClick,
      onOpenJsonClick,
    } = props;

    const vpRef = useRef<HTMLDivElement | null>(null);
    const cvRef = useRef<HTMLCanvasElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);

    const viewRef = useRef<ViewState>({ z: 1, tx: 0, ty: 0 });
    const [zoomPct, setZoomPct] = useState(100);
    const [hoverPt, setHoverPt] = useState<[number, number] | null>(null);
    const [isPanning, setIsPanning] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);

    const levelsRef = useRef<MipLevel[] | null>(null);
    const levelGenRef = useRef(0);
    const rafRef = useRef(0);
    const idleTimerRef = useRef<number | null>(null);

    const ptrRef = useRef<{
      x: number;
      y: number;
      tx: number;
      ty: number;
      hit: { type: 'point' | 'cable' | 'summary'; id: string } | null;
      moved: boolean;
      committed: boolean;
      mode: 'pan' | 'drag';
      start: [number, number];
      orig: [number, number];
    } | null>(null);

    const drawView = useCallback(
      (hq: boolean) => {
        const cv = cvRef.current;
        const vp = vpRef.current;
        const img = imgRef.current;
        if (!cv || !vp) return;
        const dpr = window.devicePixelRatio || 1;
        const cw = vp.clientWidth;
        const ch = vp.clientHeight;
        const targetW = Math.round(cw * dpr);
        const targetH = Math.round(ch * dpr);
        if (cv.width !== targetW || cv.height !== targetH) {
          cv.width = targetW;
          cv.height = targetH;
        }
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);

        const levels = levelsRef.current;
        if (img) {
          img.style.visibility = levels ? 'hidden' : 'visible';
        }
        if (!levels || !project.imageW || !project.imageH) return;

        const z = viewRef.current.z * dpr;
        const tx = viewRef.current.tx * dpr;
        const ty = viewRef.current.ty * dpr;
        const W = project.imageW;
        const H = project.imageH;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(tx, ty, W * z, H * z);

        const x0 = Math.max(0, -tx / z);
        const y0 = Math.max(0, -ty / z);
        const x1 = Math.min(W, (cv.width - tx) / z);
        const y1 = Math.min(H, (cv.height - ty) / z);
        if (x1 <= x0 || y1 <= y0) return;

        let lvl = levels[0];
        for (const candidate of levels) {
          if (candidate.k >= z * 0.9) lvl = candidate;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = hq ? 'high' : 'low';
        ctx.drawImage(
          lvl.bmp,
          x0 * lvl.k,
          y0 * lvl.k,
          (x1 - x0) * lvl.k,
          (y1 - y0) * lvl.k,
          tx + x0 * z,
          ty + y0 * z,
          (x1 - x0) * z,
          (y1 - y0) * z
        );
      },
      [project.imageW, project.imageH]
    );

    const applyView = useCallback(() => {
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const { tx, ty, z } = viewRef.current;
        if (stageRef.current) {
          stageRef.current.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
        }
        setZoomPct(Math.round(z * 1000) / 10);
        drawView(false);
        if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = window.setTimeout(() => drawView(true), 160);
      });
    }, [drawView]);

    const fit = useCallback(() => {
      const vp = vpRef.current;
      if (!vp || !project.imageW || !project.imageH) return;
      const rect = vp.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const z = Math.min(rect.width / project.imageW, rect.height / project.imageH) * 0.95;
      viewRef.current = {
        z,
        tx: (rect.width - project.imageW * z) / 2,
        ty: (rect.height - project.imageH * z) / 2,
      };
      applyView();
    }, [project.imageW, project.imageH, applyView]);

    const zoomAt = useCallback(
      (factor: number, cx: number, cy: number) => {
        const cur = viewRef.current;
        const nextZ = Math.min(Math.max(cur.z * factor, 0.01), 8);
        viewRef.current = {
          z: nextZ,
          tx: cx - ((cx - cur.tx) * nextZ) / cur.z,
          ty: cy - ((cy - cur.ty) * nextZ) / cur.z,
        };
        applyView();
      },
      [applyView]
    );

    const zoomAtCenter = useCallback(
      (factor: number) => {
        const vp = vpRef.current;
        if (!vp) return;
        const r = vp.getBoundingClientRect();
        zoomAt(factor, r.width / 2, r.height / 2);
      },
      [zoomAt]
    );

    const zoomToPoint = useCallback(
      (x: number, y: number) => {
        const vp = vpRef.current;
        if (!vp) return;
        const r = vp.getBoundingClientRect();
        const nextZ = Math.max(
          viewRef.current.z,
          Math.min(r.width, r.height) / Math.max(1, project.marker.h * 12)
        );
        viewRef.current = {
          z: nextZ,
          tx: r.width / 2 - x * nextZ,
          ty: r.height / 2 - y * nextZ,
        };
        applyView();
      },
      [project.marker.h, applyView]
    );

    useImperativeHandle(
      ref,
      () => ({
        fit,
        zoomAtCenter,
        zoomToPoint,
        getBaseImage: () => imgRef.current,
      }),
      [fit, zoomAtCenter, zoomToPoint]
    );

    // Build mipmap levels whenever image changes
    const handleImageLoad = useCallback(async () => {
      const im = imgRef.current;
      if (!im || !im.naturalWidth) return;
      const gen = ++levelGenRef.current;
      levelsRef.current = null;
      const W = im.naturalWidth;
      const H = im.naturalHeight;
      fit();
      try {
        const first = await createImageBitmap(im);
        if (gen !== levelGenRef.current) {
          first.close();
          return;
        }
        const out: MipLevel[] = [{ k: 1, bmp: first }];
        let src = first;
        let k = 1;
        while (Math.max(W, H) * k > 1500) {
          k /= 2;
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(W * k));
          cv.height = Math.max(1, Math.round(H * k));
          const ctx = cv.getContext('2d');
          if (!ctx) break;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(src, 0, 0, cv.width, cv.height);
          const nextBmp = await createImageBitmap(cv);
          cv.width = 0;
          cv.height = 0;
          if (gen !== levelGenRef.current) {
            nextBmp.close();
            return;
          }
          out.push({ k, bmp: nextBmp });
          src = nextBmp;
        }
        if (gen !== levelGenRef.current) return;
        levelsRef.current = out;
        applyView();
      } catch {
        // Fallback to native <img> rendering
        drawView(true);
      }
    }, [fit, applyView, drawView]);

    useEffect(() => {
      if (!imageUrl) {
        levelGenRef.current++;
        if (levelsRef.current) {
          levelsRef.current.forEach((l) => l.bmp.close());
          levelsRef.current = null;
        }
        drawView(false);
      }
    }, [imageUrl, drawView]);

    useEffect(() => {
      const onResize = () => {
        if (project.imageW) applyView();
      };
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }, [project.imageW, applyView]);

    // Update SVG overlay DOM cleanly
    useEffect(() => {
      const svg = svgRef.current;
      if (!svg) return;
      if (!project.imageW || !project.imageH) {
        svg.innerHTML = '';
        return;
      }
      svg.setAttribute('width', String(project.imageW));
      svg.setAttribute('height', String(project.imageH));
      svg.setAttribute('viewBox', `0 0 ${project.imageW} ${project.imageH}`);
      svg.innerHTML = buildOverlayInnerSvg(project, {
        interactive: true,
        selection,
        draftCable,
        hoverPt,
        brush,
        viewZoom: viewRef.current.z,
      });
    }, [project, selection, draftCable, hoverPt, brush, zoomPct]);

    // Wheel zoom (non-passive)
    useEffect(() => {
      const vp = vpRef.current;
      if (!vp) return;
      const onWheel = (e: WheelEvent) => {
        if (!project.imageW) return;
        e.preventDefault();
        const r = vp.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      };
      vp.addEventListener('wheel', onWheel, { passive: false });
      return () => vp.removeEventListener('wheel', onWheel);
    }, [project.imageW, zoomAt]);

    const toImgCoords = (e: React.PointerEvent): [number, number] => {
      const vp = vpRef.current;
      if (!vp) return [0, 0];
      const r = vp.getBoundingClientRect();
      return [
        (e.clientX - r.left - viewRef.current.tx) / viewRef.current.z,
        (e.clientY - r.top - viewRef.current.ty) / viewRef.current.z,
      ];
    };

    const getHitTarget = (
      target: EventTarget | null
    ): { type: 'point' | 'cable' | 'summary'; id: string } | null => {
      if (!(target instanceof Element)) return null;
      const el = target.closest('[data-type]');
      if (!el) return null;
      const type = el.getAttribute('data-type');
      const id = el.getAttribute('data-id') || '';
      if (type === 'point' || type === 'cable' || type === 'summary') {
        return { type, id };
      }
      return null;
    };

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!project.imageW || e.button > 1) return;
      const vp = vpRef.current;
      if (!vp) return;
      // Ignore clicks on floating controls
      if ((e.target as Element).closest('[data-viewport-control="true"]')) return;

      vp.setPointerCapture(e.pointerId);
      const hit = getHitTarget(e.target);
      const start = toImgCoords(e);

      if (e.button === 1) {
        ptrRef.current = {
          x: e.clientX,
          y: e.clientY,
          tx: viewRef.current.tx,
          ty: viewRef.current.ty,
          hit,
          moved: false,
          committed: false,
          mode: 'pan',
          start,
          orig: [0, 0],
        };
        return;
      }

      if (hit?.type === 'summary' && tool !== 'cable') {
        ptrRef.current = {
          x: e.clientX,
          y: e.clientY,
          tx: viewRef.current.tx,
          ty: viewRef.current.ty,
          hit,
          moved: false,
          committed: false,
          mode: 'drag',
          start,
          orig: [project.summary.x, project.summary.y],
        };
        return;
      }

      if (tool === 'select' && hit) {
        if (hit.type === 'point') {
          const pt = project.points.find((p) => p.id === hit.id);
          if (pt) {
            onSelect({ type: 'point', id: pt.id });
            ptrRef.current = {
              x: e.clientX,
              y: e.clientY,
              tx: viewRef.current.tx,
              ty: viewRef.current.ty,
              hit,
              moved: false,
              committed: false,
              mode: 'drag',
              start,
              orig: [pt.x, pt.y],
            };
            return;
          }
        } else if (hit.type === 'cable') {
          onSelect({ type: 'cable', id: hit.id });
        }
      }

      ptrRef.current = {
        x: e.clientX,
        y: e.clientY,
        tx: viewRef.current.tx,
        ty: viewRef.current.ty,
        hit,
        moved: false,
        committed: false,
        mode: 'pan',
        start,
        orig: [0, 0],
      };
    };

    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!project.imageW) return;
      const pt = toImgCoords(e);
      if (tool === 'cable' && draftCable) {
        setHoverPt(pt);
      }
      const p = ptrRef.current;
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) < 4) return;
      p.moved = true;

      if (p.mode === 'pan') {
        setIsPanning(true);
        viewRef.current = {
          ...viewRef.current,
          tx: p.tx + dx,
          ty: p.ty + dy,
        };
        applyView();
      } else if (p.mode === 'drag' && p.hit) {
        if (!p.committed) {
          onBeginDragCommit();
          p.committed = true;
        }
        const nx = Math.round(p.orig[0] + (pt[0] - p.start[0]));
        const ny = Math.round(p.orig[1] + (pt[1] - p.start[1]));
        if (p.hit.type === 'point') {
          onMovePoint(p.hit.id, nx, ny);
        } else if (p.hit.type === 'summary') {
          onMoveSummary(nx, ny);
        }
      }
    };

    const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = ptrRef.current;
      if (!p) return;
      ptrRef.current = null;
      setIsPanning(false);

      if (p.moved) {
        if (p.mode === 'drag') onEndDrag();
        return;
      }

      const hit = p.hit;
      const pt = p.start;

      if (tool === 'status' && hit && hit.type !== 'summary') {
        onApplyStatus({ type: hit.type, id: hit.id });
      } else if (tool === 'select') {
        if (!hit) onSelect(null);
      } else if (tool === 'add') {
        if (hit?.type === 'point') {
          onSelect({ type: 'point', id: hit.id });
          return;
        }
        onAddPoint(Math.round(pt[0]), Math.round(pt[1]));
      } else if (tool === 'cable') {
        onDraftCablePoint(Math.round(pt[0]), Math.round(pt[1]));
      } else if (tool === 'delete' && hit && hit.type !== 'summary') {
        onDeleteItem({ type: hit.type, id: hit.id });
      }
    };

    const hasImage = Boolean(imageUrl && project.imageW);

    return (
      <div
        ref={vpRef}
        data-testid="canvas-viewport"
        className={`relative w-full h-full overflow-hidden select-none touch-none ${
          isPanning ? 'cursor-grabbing' : hasImage && tool === 'add' ? 'cursor-crosshair' : 'cursor-default'
        } bg-slate-500`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          ptrRef.current = null;
          setIsPanning(false);
        }}
        onDoubleClick={() => {
          if (tool === 'cable') onFinishCable();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files[0];
          if (file) onDropFile(file);
        }}
      >
        <canvas
          ref={cvRef}
          className="absolute inset-0 w-full h-full pointer-events-none block"
        />

        <div
          ref={stageRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{ display: hasImage ? 'block' : 'none' }}
        >
          <img
            ref={imgRef}
            src={imageUrl || undefined}
            alt={project.sheetName || project.imageName || 'Layout CCTV'}
            onLoad={handleImageLoad}
            draggable={false}
            className="block bg-white pointer-events-none select-none"
          />
          <svg
            ref={svgRef}
            xmlns="http://www.w3.org/2000/svg"
            className="absolute left-0 top-0 overflow-visible"
          />
        </div>

        {!hasImage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8 bg-slate-100">
            <div className="max-w-md space-y-4">
              <div className="w-12 h-12 mx-auto rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Belum ada layout terbuka
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pilih file denah CCTV (JPG, PNG, atau PDF) atau seret file ke area ini. Proyek baru akan langsung dibuat dan tersimpan otomatis di Google Drive Anda.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onOpenLayoutClick}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
                >
                  Buka layout
                </button>
                <button
                  type="button"
                  onClick={onOpenJsonClick}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  Impor file JSON
                </button>
              </div>
            </div>
          </div>
        )}

        {isDragOver && (
          <div className="absolute inset-0 bg-blue-600/20 border-2 border-dashed border-blue-500 flex items-center justify-center pointer-events-none z-20">
            <div className="bg-white text-slate-900 px-5 py-3 rounded-lg shadow-lg text-sm font-medium">
              Lepas file JPG, PNG, PDF, atau .cctv.json di sini
            </div>
          </div>
        )}

        {hasImage && (
          <>
            <div
              data-viewport-control="true"
              className="absolute left-3 bottom-3 bg-white/95 border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-600 max-w-[calc(100%-150px)] truncate"
            >
              <span className="font-mono tabular-nums text-slate-800 font-medium">
                {zoomPct}%
              </span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>{TOOL_HINTS[tool](brush)}</span>
            </div>

            <div
              data-viewport-control="true"
              className="absolute right-3 bottom-3 flex items-center gap-1 bg-white/95 border border-slate-200 rounded-md p-1"
            >
              <button
                type="button"
                onClick={() => zoomAtCenter(0.8)}
                aria-label="Perkecil zoom"
                title="Perkecil (-)"
                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={fit}
                title="Tampilkan seluruh gambar (0)"
                className="px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded flex items-center gap-1"
              >
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
                Fit
              </button>
              <button
                type="button"
                onClick={() => zoomAtCenter(1.25)}
                aria-label="Perbesar zoom"
                title="Perbesar (+)"
                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  }
);
