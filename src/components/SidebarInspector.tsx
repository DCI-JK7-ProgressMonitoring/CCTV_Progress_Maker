import { useState } from 'react';
import {
  Crosshair,
  ExternalLink,
  FolderOpen,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  DriveProjectSummary,
  ProjectData,
  Selection,
  StatusKey,
} from '../types/project';
import {
  STATUSES,
  STATUS_COLORS,
  STATUS_NAMES,
  counts,
  cumCounts,
  filterAndSortPoints,
  fontRatio,
  formatShortDateId,
  rowVals,
  sizeBase,
} from '../utils/projectLogic';

interface SidebarInspectorProps {
  driveFolderId: string | null;
  driveProjects: DriveProjectSummary[];
  driveLoading: boolean;
  driveError: string | null;
  activeDriveFileId: string | null;
  project: ProjectData;
  selection: Selection | null;
  pointQuery: string;
  statusFilter: StatusKey | '';
  onPointQueryChange: (q: string) => void;
  onStatusFilterChange: (s: StatusKey | '') => void;
  onRefreshDrive: () => void;
  onOpenDriveProject: (item: DriveProjectSummary) => void;
  onRenameDriveProject: (item: DriveProjectSummary) => void;
  onDeleteDriveProject: (item: DriveProjectSummary) => void;
  onManualChange: (k: StatusKey, field: 't' | 'd', val: string) => void;
  onResetManual: () => void;
  onSelectPointFromList: (id: string, x: number, y: number) => void;
  onPointStatusChange: (id: string, status: StatusKey) => void;
  onBulkStatusChange: (status: StatusKey, ids: string[]) => void;
  onUpdateSelected: (patch: { label?: string; status?: StatusKey; note?: string }) => void;
  onDeleteSelected: () => void;
  onZoomToSelected: () => void;
  onUpdateSettings: (patch: {
    title?: string;
    prefix?: string;
    markerH?: number;
    markerFontRatio?: number;
    cableWidth?: number;
    legend?: Partial<Record<StatusKey, string>>;
    summaryShow?: boolean;
    summaryScale?: number;
    summaryPos?: 'tl' | 'tr' | 'bl' | 'br';
  }) => void;
  onLiveMarkerH?: (h: number) => void;
  onLiveFontRatio?: (ratio: number) => void;
  onLiveSummaryScale?: (scale: number) => void;
}

export function SidebarInspector(props: SidebarInspectorProps) {
  const {
    driveFolderId,
    driveProjects,
    driveLoading,
    driveError,
    activeDriveFileId,
    project,
    selection,
    pointQuery,
    statusFilter,
    onPointQueryChange,
    onStatusFilterChange,
    onRefreshDrive,
    onOpenDriveProject,
    onRenameDriveProject,
    onDeleteDriveProject,
    onManualChange,
    onResetManual,
    onSelectPointFromList,
    onPointStatusChange,
    onBulkStatusChange,
    onUpdateSelected,
    onDeleteSelected,
    onZoomToSelected,
    onUpdateSettings,
    onLiveMarkerH,
    onLiveFontRatio,
    onLiveSummaryScale,
  } = props;

  const [bulkValue, setBulkValue] = useState<string>('');

  const c = counts(project.points);
  const cum = cumCounts(c);
  const totalPts = project.points.length;
  const hasManual = STATUSES.some((k) => rowVals(k, project, c, cum).manual);
  const filteredPoints = filterAndSortPoints(project.points, pointQuery, statusFilter);

  const selectedItem = selection
    ? selection.type === 'point'
      ? project.points.find((p) => p.id === selection.id)
      : project.cables.find((x) => x.id === selection.id)
    : null;

  const base = sizeBase(project.imageW, project.imageH);
  const minH = Math.max(4, Math.round(base * 0.25));
  const maxH = Math.round(base * 4);
  const currentFontPct = Math.round(fontRatio(project.marker) * 100);

  return (
    <aside className="bg-white border-t md:border-t-0 md:border-l border-slate-200 overflow-y-auto panel-scroll min-h-0">
      {/* 1. Google Drive Projects */}
      <section className="p-3.5 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-xs font-semibold text-slate-600">
            Proyek di Google Drive
          </h2>
          <div className="flex items-center gap-1">
            {driveFolderId && (
              <a
                href={`https://drive.google.com/drive/folders/${driveFolderId}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka folder CCTV Progress Marker di Google Drive"
                aria-label="Buka folder di Google Drive"
                className="p-1 text-slate-500 hover:text-blue-600 rounded"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onRefreshDrive}
              disabled={driveLoading}
              title="Muat ulang daftar dari Google Drive"
              aria-label="Muat ulang daftar proyek"
              className="p-1 text-slate-500 hover:text-blue-600 rounded disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="border border-slate-200 rounded-md overflow-hidden max-h-56 overflow-y-auto panel-scroll">
          {driveLoading && driveProjects.length === 0 ? (
            <div className="p-2.5 space-y-2">
              <div className="h-9 rounded bg-slate-100 animate-pulse" />
              <div className="h-9 rounded bg-slate-100 animate-pulse" />
            </div>
          ) : driveError ? (
            <div className="p-3 text-xs text-rose-700 bg-rose-50 space-y-2">
              <p>{driveError}</p>
              <button
                type="button"
                onClick={onRefreshDrive}
                className="text-xs font-medium text-rose-800 underline"
              >
                Coba lagi
              </button>
            </div>
          ) : driveProjects.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 space-y-1">
              <FolderOpen className="w-4 h-4 mx-auto text-slate-400" aria-hidden="true" />
              <p>Belum ada proyek di Google Drive.</p>
              <p className="text-slate-400">Klik Buka layout untuk membuat proyek pertama.</p>
            </div>
          ) : (
            driveProjects.map((item) => {
              const isCur = item.fileId === activeDriveFileId;
              return (
                <div
                  key={item.fileId}
                  className={`flex items-center gap-2 px-2.5 py-2 border-b last:border-b-0 border-slate-100 transition-colors ${
                    isCur ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenDriveProject(item)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div
                      className={`text-xs font-semibold truncate ${
                        isCur ? 'text-blue-700' : 'text-slate-900'
                      }`}
                    >
                      {item.sheetName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                      {item.pointCount ?? 0} titik · kamera {item.cameraPct ?? 0}% ·{' '}
                      {formatShortDateId(item.modifiedTime)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRenameDriveProject(item)}
                    aria-label={`Ganti nama ${item.sheetName}`}
                    title="Ganti nama"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDriveProject(item)}
                    aria-label={`Hapus ${item.sheetName} dari Drive`}
                    title="Hapus dari Drive"
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          Folder <span className="font-medium text-slate-700">CCTV Progress Marker</span> di Drive Anda.
        </p>
      </section>

      {/* 2. Rekap Progres */}
      <section className="p-3.5 border-b border-slate-200">
        <h2 className="text-xs font-semibold text-slate-600 mb-2.5">Rekap progres</h2>
        <div className="grid grid-cols-[12px_1fr_46px_46px_28px_42px] gap-1 items-center text-[11px] text-slate-500 mb-1.5">
          <span />
          <span>Tahap</span>
          <span className="text-right">Target</span>
          <span className="text-right">Selesai</span>
          <span className="text-right">Sisa</span>
          <span className="text-right">%</span>
        </div>

        <div className="space-y-1">
          {STATUSES.map((k) => {
            const isM = k === 'merah';
            const v = rowVals(k, project, c, cum);
            const m = project.manual?.[k] || {};
            const autoDone = isM ? c.merah : cum[k];
            return (
              <div
                key={k}
                className="grid grid-cols-[12px_1fr_46px_46px_28px_42px] gap-1 items-center text-xs"
              >
                <span
                  className="w-3 h-3 rounded-full border border-slate-900/30 shrink-0"
                  style={{ backgroundColor: STATUS_COLORS[k] }}
                  aria-hidden="true"
                />
                <div className="min-w-0 leading-tight pr-0.5">
                  <span className="font-semibold text-slate-900">{STATUS_NAMES[k]}</span>{' '}
                  <span className="text-[11px] text-slate-500 truncate block">
                    {project.legend[k]}
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  aria-label={`Target ${STATUS_NAMES[k]}`}
                  value={m.t ?? ''}
                  placeholder={String(totalPts)}
                  onChange={(e) => onManualChange(k, 't', e.target.value)}
                  className={`w-full px-1 py-0.5 text-right text-xs font-mono tabular-nums rounded border bg-white ${
                    m.t != null ? 'border-orange-500 border-2' : 'border-slate-300'
                  }`}
                />
                <input
                  type="number"
                  min={0}
                  aria-label={`Selesai ${STATUS_NAMES[k]}`}
                  value={m.a ? String(v.done) : ''}
                  placeholder={String(autoDone)}
                  onChange={(e) => onManualChange(k, 'd', e.target.value)}
                  className={`w-full px-1 py-0.5 text-right text-xs font-mono tabular-nums rounded border bg-white ${
                    m.a ? 'border-orange-500 border-2' : 'border-slate-300'
                  }`}
                />
                <span className="text-right font-mono tabular-nums text-slate-700">
                  {isM ? '–' : v.rem}
                </span>
                <span className="text-right font-mono tabular-nums text-slate-500">
                  {v.target ? `${v.pct.toFixed(1)}%` : '-'}
                </span>
              </div>
            );
          })}
        </div>

        {hasManual && (
          <div className="mt-2 space-y-1">
            <button
              type="button"
              onClick={onResetManual}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200"
            >
              Reset koreksi manual
            </button>
            <p className="text-[11px] text-slate-500">
              Kotak bergaris oranye = dikoreksi manual (tetap ikut naik/turun saat titik diubah).
            </p>
          </div>
        )}

        <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex mt-3 mb-1.5">
          {STATUSES.map((k) => {
            const w = totalPts ? (c[k] / totalPts) * 100 : 0;
            return w > 0 ? (
              <span
                key={k}
                style={{ width: `${w}%`, backgroundColor: STATUS_COLORS[k] }}
                title={`${STATUS_NAMES[k]}: ${c[k]} titik`}
                className="h-full"
              />
            ) : null;
          })}
        </div>

        <p className="text-xs text-slate-700 font-mono tabular-nums">
          Total <strong>{totalPts}</strong> titik · Selesai semua: <strong>{cum.biru}</strong>{' '}
          (sisa <strong>{Math.max(0, totalPts - cum.biru)}</strong>)
        </p>

        {project.cables.length > 0 && (
          <p className="text-[11px] text-slate-500 mt-1">
            Jalur kabel: {project.cables.length} jalur
          </p>
        )}
      </section>

      {/* 3. Item Terpilih */}
      <section className="p-3.5 border-b border-slate-200">
        <h2 className="text-xs font-semibold text-slate-600 mb-2">Item terpilih</h2>
        {!selectedItem || !selection ? (
          <p className="text-xs text-slate-500 leading-relaxed">
            Belum ada item dipilih. Gunakan mode <strong className="text-slate-700">Pilih / geser</strong> lalu klik titik atau jalur kabel.
          </p>
        ) : (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2 items-center">
              <label htmlFor="sel-label" className="text-slate-500">
                {selection.type === 'point' ? 'Label titik' : 'Nama jalur'}
              </label>
              <input
                id="sel-label"
                type="text"
                value={selectedItem.label}
                onChange={(e) => onUpdateSelected({ label: e.target.value })}
                className="col-span-2 px-2 py-1 border border-slate-300 rounded font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 items-center">
              <label htmlFor="sel-status" className="text-slate-500">
                Status
              </label>
              <select
                id="sel-status"
                value={selectedItem.status}
                onChange={(e) =>
                  onUpdateSelected({ status: e.target.value as StatusKey })
                }
                className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white text-xs"
              >
                {STATUSES.map((k) => (
                  <option key={k} value={k}>
                    {STATUS_NAMES[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2 items-center">
              <label htmlFor="sel-note" className="text-slate-500">
                Keterangan
              </label>
              <input
                id="sel-note"
                type="text"
                placeholder="opsional"
                value={selectedItem.note || ''}
                onChange={(e) => onUpdateSelected({ note: e.target.value })}
                className="col-span-2 px-2 py-1 border border-slate-300 rounded text-xs"
              />
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onZoomToSelected}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                Zoom ke sini
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded hover:bg-rose-50 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hapus
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. Daftar Titik CCTV */}
      <section className="p-3.5 border-b border-slate-200">
        <h2 className="text-xs font-semibold text-slate-600 mb-2">
          Daftar titik CCTV ({filteredPoints.length})
        </h2>
        <div className="flex items-center gap-1.5 mb-2">
          <input
            type="text"
            value={pointQuery}
            onChange={(e) => onPointQueryChange(e.target.value)}
            placeholder="Cari label, mis. D-12"
            aria-label="Cari label titik CCTV"
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
          />
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as StatusKey | '')}
            aria-label="Filter status titik CCTV"
            className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="">Semua</option>
            {STATUSES.map((k) => (
              <option key={k} value={k}>
                {STATUS_NAMES[k]}
              </option>
            ))}
          </select>
        </div>

        <div className="border border-slate-200 rounded-md max-h-60 overflow-y-auto panel-scroll">
          {filteredPoints.length === 0 ? (
            <div className="p-3 text-xs text-slate-500">Tidak ada titik yang cocok.</div>
          ) : (
            filteredPoints.map((p) => {
              const isSel = selection?.type === 'point' && selection.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 px-2 py-1.5 border-b last:border-b-0 border-slate-100 ${
                    isSel ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPointFromList(p.id, p.x, p.y)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-slate-900/30 shrink-0"
                      style={{ backgroundColor: STATUS_COLORS[p.status] }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-xs text-slate-900 truncate">
                      {p.label}
                    </span>
                    {p.note && (
                      <span className="text-[11px] text-slate-400 truncate" title={p.note}>
                        {p.note}
                      </span>
                    )}
                  </button>
                  <select
                    value={p.status}
                    aria-label={`Status ${p.label}`}
                    onChange={(e) => onPointStatusChange(p.id, e.target.value as StatusKey)}
                    className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
                  >
                    {STATUSES.map((k) => (
                      <option key={k} value={k}>
                        {STATUS_NAMES[k]}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-2 mt-2">
          <span className="text-[11px] text-slate-500">Ubah semua yang tampil:</span>
          <select
            value={bulkValue}
            aria-label="Ubah status semua titik yang tampil"
            onChange={(e) => {
              const v = e.target.value as StatusKey | '';
              setBulkValue('');
              if (!v || filteredPoints.length === 0) return;
              onBulkStatusChange(
                v,
                filteredPoints.map((p) => p.id)
              );
            }}
            className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="">– Pilih status –</option>
            {STATUSES.map((k) => (
              <option key={k} value={k}>
                {STATUS_NAMES[k]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 5. Pengaturan Tampilan */}
      <section className="p-3.5 space-y-2.5">
        <h2 className="text-xs font-semibold text-slate-600">Pengaturan tampilan</h2>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-title" className="text-slate-500">
            Judul rekap
          </label>
          <input
            id="set-title"
            type="text"
            value={project.title}
            onChange={(e) => onUpdateSettings({ title: e.target.value })}
            className="px-2 py-1 border border-slate-300 rounded"
          />
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-prefix" className="text-slate-500">
            Prefix label
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-prefix"
              type="text"
              value={project.prefix}
              onChange={(e) => onUpdateSettings({ prefix: e.target.value })}
              className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
            />
            <span className="text-[11px] text-slate-400">titik baru</span>
          </div>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-h" className="text-slate-500">
            Ukuran ID
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-h"
              type="range"
              min={minH}
              max={maxH}
              step={1}
              value={project.marker.h}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (onLiveMarkerH) onLiveMarkerH(val);
                else onUpdateSettings({ markerH: val });
              }}
              className="flex-1 min-w-0 accent-blue-600"
            />
            <input
              type="number"
              aria-label="Nilai ukuran ID kamera"
              value={project.marker.h}
              onChange={(e) => onUpdateSettings({ markerH: Number(e.target.value) || project.marker.h })}
              className="w-14 px-1.5 py-0.5 border border-slate-300 rounded text-right font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-font" className="text-slate-500">
            Besar nomor
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-font"
              type="range"
              min={40}
              max={80}
              step={1}
              value={Math.min(80, Math.max(40, currentFontPct))}
              onChange={(e) => {
                const ratio = Number(e.target.value) / 100;
                if (onLiveFontRatio) onLiveFontRatio(ratio);
                else onUpdateSettings({ markerFontRatio: ratio });
              }}
              className="flex-1 min-w-0 accent-blue-600"
            />
            <span className="w-9 text-right font-mono tabular-nums text-slate-500">
              {currentFontPct}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-cable" className="text-slate-500">
            Tebal kabel
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-cable"
              type="number"
              min={2}
              step={2}
              value={project.cableWidth}
              onChange={(e) =>
                onUpdateSettings({ cableWidth: Math.max(1, Number(e.target.value) || project.cableWidth) })
              }
              className="w-20 px-2 py-1 border border-slate-300 rounded font-mono tabular-nums"
            />
            <span className="text-[11px] text-slate-400">px</span>
          </div>
        </div>

        <div className="pt-1 space-y-1.5">
          {STATUSES.map((k) => (
            <div key={k} className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
              <label htmlFor={`lg-${k}`} className="text-slate-500 flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-900/25 shrink-0"
                  style={{ backgroundColor: STATUS_COLORS[k] }}
                  aria-hidden="true"
                />
                <span>Teks {STATUS_NAMES[k].toLowerCase()}</span>
              </label>
              <input
                id={`lg-${k}`}
                type="text"
                value={project.legend[k]}
                onChange={(e) => onUpdateSettings({ legend: { [k]: e.target.value } })}
                className="px-2 py-1 border border-slate-300 rounded"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs pt-1">
          <label htmlFor="set-sum" className="text-slate-500">
            Kotak rekap
          </label>
          <select
            id="set-sum"
            value={project.summary.show ? '1' : '0'}
            onChange={(e) => onUpdateSettings({ summaryShow: e.target.value === '1' })}
            className="px-2 py-1 border border-slate-300 rounded bg-white"
          >
            <option value="1">Tampilkan</option>
            <option value="0">Sembunyikan</option>
          </select>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-center text-xs">
          <label htmlFor="set-sum-scale" className="text-slate-500">
            Ukuran rekap
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-sum-scale"
              type="range"
              min={0.3}
              max={4}
              step={0.05}
              value={project.summary.scale}
              onChange={(e) => {
                const s = Math.min(5, Math.max(0.3, Number(e.target.value) || 1));
                if (onLiveSummaryScale) onLiveSummaryScale(s);
                else onUpdateSettings({ summaryScale: s });
              }}
              className="flex-1 min-w-0 accent-blue-600"
            />
            <span className="w-10 text-right font-mono tabular-nums text-slate-500">
              {Math.round(project.summary.scale * 100)}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-2 items-start text-xs">
          <span className="text-slate-500 pt-1">Posisi rekap</span>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['tl', '↖ Kiri atas'],
                ['tr', '↗ Kanan atas'],
                ['bl', '↙ Kiri bawah'],
                ['br', '↘ Kanan bawah'],
              ] as const
            ).map(([pos, label]) => (
              <button
                key={pos}
                type="button"
                onClick={() => onUpdateSettings({ summaryPos: pos })}
                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:border-blue-500 whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 pt-1">
          Shortcut: <kbd className="font-mono">[</kbd>/<kbd className="font-mono">]</kbd> ukuran ID · <kbd className="font-mono">1</kbd>–<kbd className="font-mono">6</kbd> warna status · <kbd className="font-mono">Ctrl+S</kbd> simpan ke Drive.
        </p>
      </section>
    </aside>
  );
}
