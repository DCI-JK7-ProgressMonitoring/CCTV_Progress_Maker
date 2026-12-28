import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ProjectData } from '../types/project';
import {
  PAPERS,
  calcExportDims,
  canvasLimits,
  sanitizeBaseName,
} from '../utils/projectLogic';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  secondaryLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onSecondary?: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Lanjutkan',
  cancelLabel = 'Batal',
  secondaryLabel,
  danger = false,
  onConfirm,
  onSecondary,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md p-5">
        <div className="flex items-start justify-between gap-4">
          <h3 id="confirm-dialog-title" className="text-base font-semibold text-slate-900">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2.5 text-sm text-slate-600 whitespace-pre-line leading-relaxed">
          {message}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="px-3.5 py-2 text-sm font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            className={`px-3.5 py-2 text-sm font-medium text-white rounded-md whitespace-nowrap ${
              danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RenameDialogProps {
  open: boolean;
  initialName: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}

export function RenameDialog({
  open,
  initialName,
  onSave,
  onCancel,
}: RenameDialogProps) {
  const [name, setName] = useState(initialName);

  useEffect(() => {
    setName(initialName);
  }, [initialName, open]);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-dialog-title"
    >
      <form
        onSubmit={submit}
        className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-sm p-5"
      >
        <h3 id="rename-dialog-title" className="text-base font-semibold text-slate-900">
          Ganti nama proyek
        </h3>
        <label htmlFor="rename-input" className="block mt-3 text-xs font-medium text-slate-600">
          Nama layout / proyek
        </label>
        <input
          id="rename-input"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-600"
          placeholder="Contoh: Level 1 Zona IDF D"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="px-3.5 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            Simpan nama
          </button>
        </div>
      </form>
    </div>
  );
}

interface ExportDialogProps {
  open: boolean;
  project: ProjectData;
  onExport: (opts: { sizeKey: string; dpi: number; quality: number; filename: string }) => void;
  onCancel: () => void;
}

export function ExportDialog({
  open,
  project,
  onExport,
  onCancel,
}: ExportDialogProps) {
  const [sizeKey, setSizeKey] = useState('A3');
  const [dpi, setDpi] = useState(600);
  const [quality, setQuality] = useState(95);
  const [filename, setFilename] = useState('');

  useEffect(() => {
    if (!open) return;
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    setFilename(
      `${sanitizeBaseName(project.sheetName || project.imageName)}_progress_${d.getFullYear()}${pad(
        d.getMonth() + 1
      )}${pad(d.getDate())}`
    );
  }, [open, project.sheetName, project.imageName]);

  if (!open) return null;

  const dims = calcExportDims(project.imageW, project.imageH, sizeKey, dpi);
  const lim = canvasLimits(dims.outW, dims.outH);
  const mp = ((dims.outW * dims.outH) / 1e6).toFixed(0);
  const orient = project.imageW >= project.imageH ? 'landscape' : 'portrait';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-dialog-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg p-5">
        <div className="flex items-start justify-between gap-4">
          <h3 id="export-dialog-title" className="text-base font-semibold text-slate-900">
            Export JPG Resolusi Tinggi
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog export"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="ex-size" className="text-sm text-slate-600">
              Ukuran
            </label>
            <select
              id="ex-size"
              value={sizeKey}
              onChange={(e) => setSizeKey(e.target.value)}
              className="col-span-2 px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="orig">
                Resolusi asli gambar ({project.imageW} × {project.imageH} px)
              </option>
              {Object.keys(PAPERS).map((k) => (
                <option key={k} value={k}>
                  Kertas {k} ({orient})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="ex-dpi" className="text-sm text-slate-600">
              DPI
            </label>
            <input
              id="ex-dpi"
              type="number"
              min={150}
              step={50}
              value={dpi}
              onChange={(e) => setDpi(Number(e.target.value) || 600)}
              className="col-span-2 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="ex-q" className="text-sm text-slate-600">
              Kualitas JPG (%)
            </label>
            <input
              id="ex-q"
              type="number"
              min={80}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value) || 95)}
              className="col-span-2 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="ex-name" className="text-sm text-slate-600">
              Nama file
            </label>
            <input
              id="ex-name"
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="col-span-2 px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="mt-4 text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded-md p-3">
          <p className="font-mono tabular-nums">
            Output: <strong>{dims.outW} × {dims.outH} px</strong> ({mp} MP) · cetak{' '}
            {dims.mm[0].toFixed(0)} × {dims.mm[1].toFixed(0)} mm @ {dims.dpi} DPI
          </p>
          {dims.k && dims.k > 1.05 && (
            <p>
              Layout diperbesar {dims.k.toFixed(2)}×; titik, label, dan kotak rekap tetap tajam (vektor).
            </p>
          )}
          {!lim.ok && (
            <p className="text-rose-700 font-medium">
              Terlalu besar untuk browser (maks ±268 MP / 32767 px per sisi). Pilih kertas lebih kecil atau turunkan DPI.
            </p>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!lim.ok}
            onClick={() => onExport({ sizeKey, dpi, quality, filename })}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            Export JPG
          </button>
        </div>
      </div>
    </div>
  );
}

interface PdfDialogProps {
  open: boolean;
  numPages: number;
  onConfirm: (page: number, dpi: number) => void;
  onCancel: () => void;
}

export function PdfDialog({ open, numPages, onConfirm, onCancel }: PdfDialogProps) {
  const [page, setPage] = useState(1);
  const [dpi, setDpi] = useState(600);

  useEffect(() => {
    setPage(1);
  }, [open, numPages]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-dialog-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md p-5">
        <div className="flex items-start justify-between gap-4">
          <h3 id="pdf-dialog-title" className="text-base font-semibold text-slate-900">
            Buka Layout PDF
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog PDF"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="pdf-page" className="text-sm text-slate-600">
              Halaman
            </label>
            <div className="col-span-2 flex items-center gap-2">
              <input
                id="pdf-page"
                type="number"
                min={1}
                max={numPages}
                value={page}
                onChange={(e) => setPage(Math.max(1, Math.min(numPages, Number(e.target.value) || 1)))}
                className="w-24 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
              />
              <span className="text-xs text-slate-500">dari {numPages}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 items-center">
            <label htmlFor="pdf-dpi" className="text-sm text-slate-600">
              Resolusi (DPI)
            </label>
            <input
              id="pdf-dpi"
              type="number"
              min={150}
              step={50}
              value={dpi}
              onChange={(e) => setDpi(Math.max(150, Number(e.target.value) || 600))}
              className="col-span-2 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          PDF vektor dari CAD akan dirender tajam pada resolusi pilihan Anda.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onConfirm(page, dpi)}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
          >
            Buka Halaman
          </button>
        </div>
      </div>
    </div>
  );
}
