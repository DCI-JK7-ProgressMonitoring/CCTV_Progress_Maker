import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Cloud,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderUp,
  Loader2,
  LogOut,
  MousePointer2,
  Paintbrush,
  PlusCircle,
  Redo2,
  Save,
  ScanLine,
  Spline,
  Trash2,
  Undo2,
} from 'lucide-react';
import { CanvasViewport, type CanvasViewportHandle } from './components/CanvasViewport';
import {
  ConfirmDialog,
  ExportDialog,
  PdfDialog,
  RenameDialog,
} from './components/Modals';
import { SidebarInspector } from './components/SidebarInspector';
import { SignedOutLanding } from './components/SignedOutLanding';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import {
  DriveAuthError,
  createDriveProject,
  deleteDriveProject,
  downloadDriveFileBlob,
  downloadDriveProject,
  ensureAppFolder,
  listDriveProjects,
  updateDriveProject,
  uploadLayoutImage,
} from './services/drive';
import type {
  DriveProjectSummary,
  ProjectData,
  Selection,
  StatusKey,
  SyncState,
  ToolKey,
} from './types/project';
import { runAutoDetect } from './utils/autoDetect';
import { getSummaryBoxMetrics } from './utils/overlaySvg';
import {
  type PdfDocumentProxy,
  blobToDataUrl,
  exportProjectJpg,
  loadPdfJs,
  renderPdfPageToBlob,
  triggerDownload,
} from './utils/pdfAndExport';
import {
  STATUSES,
  STATUS_COLORS,
  STATUS_KEY_LABELS,
  STATUS_NAMES,
  STATUS_SHORTCUT_KEYS,
  applyManualOverride,
  buildCsvContent,
  counts,
  defaultProject,
  formatTimeId,
  getSheetName,
  mergeProject,
  nextLabel,
  sanitizeBaseName,
  scaleMarkerH,
  uid,
} from './utils/projectLogic';

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  secondaryLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onSecondary?: () => void;
}

export default function App() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Google Drive state
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [driveProjects, setDriveProjects] = useState<DriveProjectSummary[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [activeDriveFileId, setActiveDriveFileId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>({ status: 'idle' });

  // Editor state
  const [project, setProject] = useState<ProjectData>(() => defaultProject());
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [tool, setTool] = useState<ToolKey>('status');
  const [brush, setBrush] = useState<StatusKey>('hijau');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [draftCable, setDraftCable] = useState<[number, number][] | null>(null);
  const [pointQuery, setPointQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusKey | ''>('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // UI feedback / modals
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [renameTarget, setRenameTarget] = useState<DriveProjectSummary | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [pendingPdfName, setPendingPdfName] = useState('');

  // Refs for stable callbacks & autosave
  const viewportRef = useRef<CanvasViewportHandle | null>(null);
  const fileImgInputRef = useRef<HTMLInputElement | null>(null);
  const fileJsonInputRef = useRef<HTMLInputElement | null>(null);
  const imageBlobRef = useRef<Blob | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const projectRef = useRef<ProjectData>(project);
  const activeFileIdRef = useRef<string | null>(activeDriveFileId);
  const folderIdRef = useRef<string | null>(driveFolderId);
  const saveTimerRef = useRef<number | null>(null);
  const isSavingRef = useRef(false);
  const pendingSaveAfterRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  useEffect(() => {
    activeFileIdRef.current = activeDriveFileId;
  }, [activeDriveFileId]);
  useEffect(() => {
    folderIdRef.current = driveFolderId;
  }, [driveFolderId]);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Sesi Google Drive telah berakhir. Silakan masuk kembali untuk melanjutkan simpan otomatis.');
  }, []);

  const setActiveBlob = useCallback((blob: Blob | null) => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
    imageBlobRef.current = blob;
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      imageUrlRef.current = nextUrl;
      setImageUrl(nextUrl);
    } else {
      setImageUrl(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshDriveList = useCallback(
    async (overrideToken?: string, overrideFolderId?: string) => {
      const tk = overrideToken || getAccessToken();
      if (!tk) return;
      setDriveLoading(true);
      setDriveError(null);
      try {
        const fid = overrideFolderId || folderIdRef.current || (await ensureAppFolder(tk));
        setDriveFolderId(fid);
        folderIdRef.current = fid;
        const list = await listDriveProjects(tk, fid);
        setDriveProjects(list);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        setDriveError(err instanceof Error ? err.message : 'Gagal memuat folder Google Drive.');
      } finally {
        setDriveLoading(false);
      }
    },
    [handleAuthExpired]
  );

  // Sync a single item's summary metadata inside sidebar list without extra API call
  const upsertSidebarSummary = useCallback(
    (fileId: string, proj: ProjectData, modifiedTime: string) => {
      const c = counts(proj.points);
      const n = proj.points.length;
      const pct = n ? Math.round((c.biru / n) * 100) : 0;
      const entry: DriveProjectSummary = {
        fileId,
        name: `${sanitizeBaseName(getSheetName(proj))}.cctv.json`,
        sheetName: getSheetName(proj),
        modifiedTime,
        driveImageFileId: proj.driveImageFileId,
        driveImageMimeType: proj.driveImageMimeType,
        pointCount: n,
        cameraPct: pct,
      };
      setDriveProjects((prev) => {
        const idx = prev.findIndex((p) => p.fileId === fileId);
        if (idx < 0) return [entry, ...prev];
        const copy = prev.slice();
        copy[idx] = entry;
        return copy.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1));
      });
    },
    []
  );

  // Immediate Drive save (JSON only for existing file; creates file + uploads image if brand new)
  const saveNowToDrive = useCallback(
    async (explicitProject?: ProjectData, explicitImageBlob?: Blob | null) => {
      const tk = getAccessToken();
      const proj = explicitProject || projectRef.current;
      if (!tk || !proj.imageW) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (isSavingRef.current) {
        pendingSaveAfterRef.current = true;
        return;
      }
      isSavingRef.current = true;
      setSyncState({ status: 'saving' });

      try {
        const fid = folderIdRef.current || (await ensureAppFolder(tk));
        if (!folderIdRef.current) {
          setDriveFolderId(fid);
          folderIdRef.current = fid;
        }
        const existingId = activeFileIdRef.current;
        if (!existingId) {
          const created = await createDriveProject(
            tk,
            fid,
            proj,
            explicitImageBlob ?? imageBlobRef.current
          );
          setActiveDriveFileId(created.fileId);
          activeFileIdRef.current = created.fileId;
          setProject((prev) => ({
            ...prev,
            driveImageFileId: created.project.driveImageFileId,
            driveImageMimeType: created.project.driveImageMimeType,
            updatedAt: created.project.updatedAt,
          }));
          upsertSidebarSummary(created.fileId, created.project, created.modifiedTime);
          setSyncState({ status: 'saved', at: formatTimeId(created.modifiedTime) });
        } else {
          const updated = await updateDriveProject(tk, existingId, proj);
          upsertSidebarSummary(existingId, proj, updated.modifiedTime);
          setSyncState({ status: 'saved', at: formatTimeId(updated.modifiedTime) });
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        setSyncState({
          status: 'error',
          message: err instanceof Error ? err.message : 'Gagal menyimpan ke Google Drive.',
        });
      } finally {
        isSavingRef.current = false;
        if (pendingSaveAfterRef.current) {
          pendingSaveAfterRef.current = false;
          void saveNowToDrive();
        }
      }
    },
    [handleAuthExpired, upsertSidebarSummary]
  );

  // Debounced auto-save
  const scheduleAutoSave = useCallback(() => {
    if (!projectRef.current.imageW || !getAccessToken()) return;
    setSyncState({ status: 'dirty' });
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveNowToDrive();
    }, 1100);
  }, [saveNowToDrive]);

  const commitHistory = useCallback(() => {
    const snap = JSON.stringify(projectRef.current);
    setUndoStack((prev) => {
      const next = prev.concat(snap);
      return next.length > 200 ? next.slice(next.length - 200) : next;
    });
    setRedoStack([]);
  }, []);

  const mutateProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData, skipHistory = false) => {
      if (!skipHistory) commitHistory();
      setProject((prev) => {
        const next = updater(prev);
        projectRef.current = next;
        return next;
      });
      scheduleAutoSave();
    },
    [commitHistory, scheduleAutoSave]
  );

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => r.concat(JSON.stringify(projectRef.current)));
      const restored = mergeProject(JSON.parse(last));
      projectRef.current = restored;
      setProject(restored);
      setSelection(null);
      scheduleAutoSave();
      return prev.slice(0, -1);
    });
  }, [scheduleAutoSave]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => u.concat(JSON.stringify(projectRef.current)));
      const restored = mergeProject(JSON.parse(last));
      projectRef.current = restored;
      setProject(restored);
      setSelection(null);
      scheduleAutoSave();
      return prev.slice(0, -1);
    });
  }, [scheduleAutoSave]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Load Drive folder & project list once authenticated
  useEffect(() => {
    if (!needsAuth && token) {
      void refreshDriveList(token);
    }
  }, [needsAuth, token, refreshDriveList]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch {
      setAuthNotice('Proses masuk dibatalkan atau pop-up diblokir. Izinkan pop-up dan coba lagi.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    if (saveTimerRef.current) {
      await saveNowToDrive();
    }
    await logout();
    setDriveProjects([]);
    setDriveFolderId(null);
    folderIdRef.current = null;
    setActiveDriveFileId(null);
    activeFileIdRef.current = null;
    setActiveBlob(null);
    setProject(defaultProject());
    setSelection(null);
    setUndoStack([]);
    setRedoStack([]);
    setSyncState({ status: 'idle' });
  };

  // Measure image dimensions from Blob
  const measureBlob = (blob: Blob): Promise<{ w: number; h: number }> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ w: im.naturalWidth, h: im.naturalHeight });
      };
      im.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('File gambar tidak dapat dibuka.'));
      };
      im.src = url;
    });

  // Load new layout image either as a new Drive project or replacing current layout
  const applyNewLayoutBlob = useCallback(
    async (blob: Blob, imageName: string, replaceExisting: boolean) => {
      setBusyMsg('Memuat gambar layout dan menyimpan ke Google Drive…');
      try {
        const { w, h } = await measureBlob(blob);
        const tk = getAccessToken();
        if (!tk) {
          handleAuthExpired();
          return;
        }
        const fid = folderIdRef.current || (await ensureAppFolder(tk));
        setDriveFolderId(fid);
        folderIdRef.current = fid;

        if (!replaceExisting) {
          if (saveTimerRef.current) await saveNowToDrive();
          const cur = projectRef.current;
          const markerH = Math.round(Math.max(w, h) / 72);
          const nextProj: ProjectData = {
            ...defaultProject(),
            title: cur.title,
            prefix: cur.prefix,
            legend: { ...cur.legend },
            imageName,
            sheetName: imageName.replace(/\.[^.]+$/, ''),
            imageW: w,
            imageH: h,
            marker: { h: markerH, font: Math.round(markerH * 0.62) },
            cableWidth: Math.max(2, Math.round(markerH * 0.15)),
            summary: {
              show: true,
              x: Math.round(w * 0.02),
              y: Math.round(h * 0.02),
              scale: 1,
            },
          };
          const created = await createDriveProject(tk, fid, nextProj, blob);
          setActiveDriveFileId(created.fileId);
          activeFileIdRef.current = created.fileId;
          setProject(created.project);
          projectRef.current = created.project;
          setActiveBlob(blob);
          setUndoStack([]);
          setRedoStack([]);
          setSelection(null);
          upsertSidebarSummary(created.fileId, created.project, created.modifiedTime);
          setSyncState({ status: 'saved', at: formatTimeId(created.modifiedTime) });
          showToast('Proyek baru dibuat dan tersimpan di Google Drive.');
        } else {
          const cur = projectRef.current;
          const uploaded = await uploadLayoutImage(
            tk,
            fid,
            blob,
            imageName,
            cur.driveImageFileId
          );
          const nextProj: ProjectData = {
            ...cur,
            imageName,
            imageW: w,
            imageH: h,
            driveImageFileId: uploaded.fileId,
            driveImageMimeType: uploaded.mimeType,
          };
          setProject(nextProj);
          projectRef.current = nextProj;
          setActiveBlob(blob);
          await saveNowToDrive(nextProj);
          showToast('Gambar layout diperbarui di Google Drive.');
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Gagal memuat layout.', 'error');
      } finally {
        setBusyMsg(null);
      }
    },
    [handleAuthExpired, saveNowToDrive, setActiveBlob, showToast, upsertSidebarSummary]
  );

  const promptNewOrReplaceLayout = useCallback(
    (blob: Blob, imageName: string) => {
      if (!projectRef.current.imageW) {
        void applyNewLayoutBlob(blob, imageName, false);
        return;
      }
      setConfirmState({
        title: 'Buka gambar layout baru',
        message:
          'Tambahkan sebagai proyek baru di Google Drive, atau ganti gambar layout pada proyek aktif (titik yang ada tetap dipertahankan)?',
        confirmLabel: 'Proyek baru',
        secondaryLabel: 'Ganti layout ini',
        onConfirm: () => {
          setConfirmState(null);
          void applyNewLayoutBlob(blob, imageName, false);
        },
        onSecondary: () => {
          setConfirmState(null);
          void applyNewLayoutBlob(blob, imageName, true);
        },
      });
    },
    [applyNewLayoutBlob]
  );

  // Open project JSON file (self-contained with embedded image)
  const openLocalJsonProject = useCallback(
    async (file: File) => {
      setBusyMsg('Membuka file proyek JSON…');
      try {
        const raw = JSON.parse(await file.text()) as Partial<ProjectData> &
          Record<string, unknown> & { image?: string };
        if (!Array.isArray(raw.points)) {
          throw new Error('Format file proyek tidak valid.');
        }
        const imgDataUrl = typeof raw.image === 'string' ? raw.image : undefined;
        delete raw.image;
        const np = mergeProject(raw);

        if (imgDataUrl) {
          const blob = await (await fetch(imgDataUrl)).blob();
          const { w, h } = await measureBlob(blob);
          np.imageW = w;
          np.imageH = h;
          const tk = getAccessToken();
          if (!tk) {
            handleAuthExpired();
            return;
          }
          const fid = folderIdRef.current || (await ensureAppFolder(tk));
          setDriveFolderId(fid);
          folderIdRef.current = fid;
          if (saveTimerRef.current) await saveNowToDrive();

          const created = await createDriveProject(tk, fid, np, blob);
          setActiveDriveFileId(created.fileId);
          activeFileIdRef.current = created.fileId;
          setProject(created.project);
          projectRef.current = created.project;
          setActiveBlob(blob);
          setUndoStack([]);
          setRedoStack([]);
          setSelection(null);
          upsertSidebarSummary(created.fileId, created.project, created.modifiedTime);
          setSyncState({ status: 'saved', at: formatTimeId(created.modifiedTime) });
          showToast('Proyek JSON berhasil diimpor ke Google Drive.');
        } else {
          if (!projectRef.current.imageW) {
            showToast(
              'File JSON tidak berisi gambar. Buka layout dulu, lalu impor JSON kembali.',
              'error'
            );
            return;
          }
          const cur = projectRef.current;
          const merged: ProjectData = {
            ...np,
            imageW: cur.imageW,
            imageH: cur.imageH,
            imageName: cur.imageName,
            driveImageFileId: cur.driveImageFileId,
            driveImageMimeType: cur.driveImageMimeType,
          };
          mutateProject(() => merged);
          showToast('Data titik JSON diterapkan ke layout aktif.');
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Gagal membuka file JSON.', 'error');
      } finally {
        setBusyMsg(null);
      }
    },
    [handleAuthExpired, mutateProject, saveNowToDrive, setActiveBlob, showToast, upsertSidebarSummary]
  );

  const handleOpenFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (/\.json$/i.test(file.name)) {
        await openLocalJsonProject(file);
        return;
      }
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        setBusyMsg('Membaca file PDF…');
        try {
          const lib = await loadPdfJs();
          const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
          setPendingPdfName(file.name.replace(/\.pdf$/i, '') + '.jpg');
          setPdfDoc(doc);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Gagal membaca PDF.', 'error');
        } finally {
          setBusyMsg(null);
        }
        return;
      }
      promptNewOrReplaceLayout(file, file.name);
    },
    [openLocalJsonProject, promptNewOrReplaceLayout, showToast]
  );

  const handleOpenDriveProject = useCallback(
    async (item: DriveProjectSummary) => {
      if (item.fileId === activeFileIdRef.current) return;
      const tk = getAccessToken();
      if (!tk) {
        handleAuthExpired();
        return;
      }
      setBusyMsg(`Memuat "${item.sheetName}" dari Google Drive…`);
      try {
        if (saveTimerRef.current) await saveNowToDrive();
        const { project: loadedProj, embeddedImageDataUrl } = await downloadDriveProject(
          tk,
          item.fileId
        );
        let imgBlob: Blob | null = null;
        if (loadedProj.driveImageFileId) {
          imgBlob = await downloadDriveFileBlob(tk, loadedProj.driveImageFileId);
        } else if (embeddedImageDataUrl) {
          imgBlob = await (await fetch(embeddedImageDataUrl)).blob();
        }
        if (!imgBlob) {
          throw new Error('Gambar layout tidak ditemukan di Google Drive.');
        }
        setActiveDriveFileId(item.fileId);
        activeFileIdRef.current = item.fileId;
        setProject(loadedProj);
        projectRef.current = loadedProj;
        setActiveBlob(imgBlob);
        setUndoStack([]);
        setRedoStack([]);
        setSelection(null);
        setDraftCable(null);
        setSyncState({ status: 'saved', at: formatTimeId(item.modifiedTime) });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Gagal memuat proyek.', 'error');
      } finally {
        setBusyMsg(null);
      }
    },
    [handleAuthExpired, saveNowToDrive, setActiveBlob, showToast]
  );

  const handleRenameDriveProject = (item: DriveProjectSummary, nextName: string) => {
    setRenameTarget(null);
    const tk = getAccessToken();
    if (!tk) {
      handleAuthExpired();
      return;
    }
    if (item.fileId === activeFileIdRef.current) {
      mutateProject((prev) => ({ ...prev, sheetName: nextName }));
      showToast('Nama proyek diperbarui.');
      return;
    }
    setBusyMsg('Mengganti nama proyek di Google Drive…');
    void (async () => {
      try {
        const { project: loaded } = await downloadDriveProject(tk, item.fileId);
        const updated = { ...loaded, sheetName: nextName };
        const res = await updateDriveProject(tk, item.fileId, updated);
        upsertSidebarSummary(item.fileId, updated, res.modifiedTime);
        showToast('Nama proyek diperbarui di Google Drive.');
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Gagal mengganti nama.', 'error');
      } finally {
        setBusyMsg(null);
      }
    })();
  };

  const requestDeleteDriveProject = (item: DriveProjectSummary) => {
    setConfirmState({
      title: 'Hapus proyek dari Google Drive?',
      message: `Proyek "${item.sheetName}" beserta gambar layout-nya akan dihapus permanen dari folder Google Drive Anda.`,
      confirmLabel: 'Hapus dari Drive',
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        const tk = getAccessToken();
        if (!tk) {
          handleAuthExpired();
          return;
        }
        setBusyMsg('Menghapus proyek dari Google Drive…');
        void (async () => {
          try {
            await deleteDriveProject(tk, item.fileId, item.driveImageFileId);
            setDriveProjects((prev) => prev.filter((p) => p.fileId !== item.fileId));
            if (item.fileId === activeFileIdRef.current) {
              if (saveTimerRef.current) {
                window.clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
              }
              setActiveDriveFileId(null);
              activeFileIdRef.current = null;
              setActiveBlob(null);
              setProject(defaultProject());
              setSelection(null);
              setUndoStack([]);
              setRedoStack([]);
              setSyncState({ status: 'idle' });
            }
            showToast('Proyek dihapus dari Google Drive.');
          } catch (err) {
            if (err instanceof DriveAuthError) {
              handleAuthExpired();
              return;
            }
            showToast(err instanceof Error ? err.message : 'Gagal menghapus proyek.', 'error');
          } finally {
            setBusyMsg(null);
          }
        })();
      },
    });
  };

  // Cable & editing helpers
  const finishCable = useCallback(() => {
    setDraftCable((draft) => {
      if (draft && draft.length >= 2) {
        const cur = projectRef.current;
        const pts = draft.filter(
          (q, i) => i === 0 || Math.hypot(q[0] - draft[i - 1][0], q[1] - draft[i - 1][1]) > cur.cableWidth
        );
        if (pts.length >= 2) {
          const newCable = {
            id: uid(),
            label: `Kabel ${cur.cables.length + 1}`,
            status: brush,
            note: '',
            pts,
          };
          mutateProject((prev) => ({
            ...prev,
            cables: prev.cables.concat(newCable),
          }));
          setSelection({ type: 'cable', id: newCable.id });
        }
      }
      return null;
    });
  }, [brush, mutateProject]);

  const changeTool = useCallback(
    (next: ToolKey) => {
      if (tool === 'cable' && next !== 'cable') finishCable();
      setTool(next);
    },
    [tool, finishCable]
  );

  const deleteSelectedItem = useCallback(
    (target: Selection) => {
      mutateProject((prev) =>
        target.type === 'point'
          ? { ...prev, points: prev.points.filter((p) => p.id !== target.id) }
          : { ...prev, cables: prev.cables.filter((c) => c.id !== target.id) }
      );
      setSelection((cur) => (cur?.id === target.id ? null : cur));
    },
    [mutateProject]
  );

  // Download offline JSON backup
  const handleDownloadJsonBackup = async () => {
    if (!project.imageW) return;
    setBusyMsg('Menyiapkan backup JSON…');
    try {
      const imageDataUrl = imageBlobRef.current
        ? await blobToDataUrl(imageBlobRef.current)
        : null;
      const payload = { ...project, image: imageDataUrl };
      triggerDownload(
        new Blob([JSON.stringify(payload)], { type: 'application/json' }),
        `${sanitizeBaseName(getSheetName(project))}.cctv.json`
      );
    } finally {
      setBusyMsg(null);
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    if (!project.points.length) {
      showToast('Belum ada titik CCTV untuk diekspor.', 'error');
      return;
    }
    const csv = buildCsvContent(project);
    triggerDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${sanitizeBaseName(getSheetName(project))}_rekap.csv`
    );
  };

  // Auto Detect OCR
  const requestAutoDetect = () => {
    if (!project.imageW) {
      showToast('Buka layout terlebih dahulu.', 'error');
      return;
    }
    setConfirmState({
      title: 'Jalankan deteksi otomatis (OCR)?',
      message:
        'Sistem akan mencari penanda berwarna (biru, ungu, oranye, hijau, kuning, merah) pada gambar layout dan membaca labelnya menggunakan OCR. Titik yang sudah ada di posisi sama akan diperbarui statusnya.',
      confirmLabel: 'Mulai deteksi',
      onConfirm: () => {
        setConfirmState(null);
        const im = viewportRef.current?.getBaseImage();
        if (!im) return;
        void (async () => {
          try {
            const res = await runAutoDetect(projectRef.current, im, (m) => setBusyMsg(m));
            if (res.detected === 0) {
              showToast('Tidak ditemukan penanda berwarna di gambar ini.', 'error');
              return;
            }
            mutateProject(() => res.nextProject);
            if (res.unread > 0) setPointQuery('?');
            showToast(
              `Terdeteksi ${res.detected} penanda: ${res.added} baru, ${res.updated} diperbarui${
                res.unread ? `, ${res.unread} label "?"` : ''
              }.${res.ocrWarning ? ` (${res.ocrWarning})` : ''}`
            );
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Gagal deteksi otomatis.', 'error');
          } finally {
            setBusyMsg(null);
          }
        })();
      },
    });
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (needsAuth) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.matches('input,textarea,select')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 's') {
        e.preventDefault();
        void saveNowToDrive();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (k === 'escape') {
        if (draftCable) setDraftCable(null);
        else setSelection(null);
      } else if (k === 'enter' && draftCable) {
        finishCable();
      } else if (k === '[' || k === ']') {
        mutateProject((prev) => ({
          ...prev,
          marker: scaleMarkerH(prev.marker, prev.marker.h * (k === ']' ? 1.1 : 1 / 1.1)),
        }));
      } else if ((k === 'delete' || k === 'backspace') && selection) {
        deleteSelectedItem(selection);
      } else if (STATUS_SHORTCUT_KEYS[k]) {
        const nextStatus = STATUS_SHORTCUT_KEYS[k];
        if (selection) {
          mutateProject((prev) =>
            selection.type === 'point'
              ? {
                  ...prev,
                  points: prev.points.map((p) =>
                    p.id === selection.id ? { ...p, status: nextStatus } : p
                  ),
                }
              : {
                  ...prev,
                  cables: prev.cables.map((c) =>
                    c.id === selection.id ? { ...c, status: nextStatus } : c
                  ),
                }
          );
        }
        setBrush(nextStatus);
      } else if (k === 's') changeTool('status');
      else if (k === 'v') changeTool('select');
      else if (k === 'a') changeTool('add');
      else if (k === 'k') changeTool('cable');
      else if (k === 'd') changeTool('delete');
      else if (k === '+' || k === '=') viewportRef.current?.zoomAtCenter(1.25);
      else if (k === '-') viewportRef.current?.zoomAtCenter(0.8);
      else if (k === '0') viewportRef.current?.fit();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    needsAuth,
    draftCable,
    selection,
    undo,
    redo,
    saveNowToDrive,
    finishCable,
    mutateProject,
    deleteSelectedItem,
    changeTool,
  ]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" aria-hidden="true" />
        <p className="text-sm font-medium">Memeriksa sesi Google Drive…</p>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const toolsMeta: { key: ToolKey; label: string; keyHint: string; icon: typeof Paintbrush }[] = [
    { key: 'status', label: 'Beri status', keyHint: 'S', icon: Paintbrush },
    { key: 'select', label: 'Pilih / geser', keyHint: 'V', icon: MousePointer2 },
    { key: 'add', label: 'Tambah titik', keyHint: 'A', icon: PlusCircle },
    { key: 'cable', label: 'Jalur kabel', keyHint: 'K', icon: Spline },
    { key: 'delete', label: 'Hapus', keyHint: 'D', icon: Trash2 },
  ];

  const renderSyncLabel = () => {
    if (syncState.status === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-blue-700 whitespace-nowrap">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          Menyimpan ke Drive…
        </span>
      );
    }
    if (syncState.status === 'saved') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 whitespace-nowrap">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          Tersimpan {syncState.at}
        </span>
      );
    }
    if (syncState.status === 'dirty') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
          <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
          Menunggu simpan…
        </span>
      );
    }
    if (syncState.status === 'error') {
      return (
        <button
          type="button"
          onClick={() => void saveNowToDrive()}
          className="inline-flex items-center gap-1.5 text-xs text-rose-700 hover:underline whitespace-nowrap"
          title={syncState.message}
        >
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          Gagal simpan · Coba lagi
        </button>
      );
    }
    return null;
  };

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CCTV Progress Marker
          </h1>
          {project.imageW > 0 && (
            <>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-sm text-slate-600 truncate hidden sm:inline max-w-[260px]">
                {getSheetName(project)}
              </span>
            </>
          )}
          <div className="hidden md:flex items-center">{renderSyncLabel()}</div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void saveNowToDrive()}
            disabled={!project.imageW || syncState.status === 'saving'}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            Simpan
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={!project.imageW}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export JPG
          </button>
          <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" aria-hidden="true" />
          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
            {user?.photoURL && (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Akun Google'}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full border border-slate-200"
              />
            )}
            <span className="max-w-[140px] truncate">{user?.email}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar dari akun Google"
            aria-label="Keluar dari akun Google"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Compact Workspace Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto panel-scroll shrink-0">
        <button
          type="button"
          onClick={() => fileImgInputRef.current?.click()}
          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-blue-500 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
          Buka layout
        </button>
        <button
          type="button"
          onClick={() => fileJsonInputRef.current?.click()}
          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-500 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          title="Impor file proyek .cctv.json"
        >
          <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
          Impor JSON
        </button>
        <button
          type="button"
          onClick={requestAutoDetect}
          disabled={!project.imageW}
          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-500 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
          Deteksi OCR
        </button>

        <span className="h-5 w-px bg-slate-300 mx-1 shrink-0" aria-hidden="true" />

        {toolsMeta.map(({ key, label, keyHint, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => changeTool(key)}
            title={`${label} (${keyHint})`}
            aria-pressed={tool === key}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tool === key
                ? 'bg-blue-50 border-blue-600 text-blue-700'
                : 'bg-white border-slate-300 text-slate-700 hover:border-blue-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}

        <span className="h-5 w-px bg-slate-300 mx-1 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Pilih warna status">
          {STATUSES.map((k) => {
            const active = brush === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setBrush(k);
                  if (tool !== 'add' && tool !== 'cable') changeTool('status');
                }}
                title={`${STATUS_NAMES[k]}: ${project.legend[k]} (${STATUS_KEY_LABELS[k]})`}
                aria-pressed={active}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-50 border-blue-600 text-blue-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-blue-400'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-900/35 shrink-0"
                  style={{ backgroundColor: STATUS_COLORS[k] }}
                  aria-hidden="true"
                />
                {STATUS_NAMES[k]}
              </button>
            );
          })}
        </div>

        <span className="h-5 w-px bg-slate-300 mx-1 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={undo}
          disabled={undoStack.length === 0}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className="p-1.5 text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-400 disabled:opacity-40 shrink-0"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={redoStack.length === 0}
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
          className="p-1.5 text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-400 disabled:opacity-40 shrink-0"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="h-5 w-px bg-slate-300 mx-1 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!project.points.length}
          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-500 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          Export Excel
        </button>
        <button
          type="button"
          onClick={handleDownloadJsonBackup}
          disabled={!project.imageW}
          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:border-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          title="Unduh file backup .cctv.json ke komputer"
        >
          Backup JSON
        </button>
      </div>

      {/* Main Split Workspace */}
      <main className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_348px] grid-rows-[55%_45%] md:grid-rows-1">
        <CanvasViewport
          ref={viewportRef}
          project={project}
          imageUrl={imageUrl}
          tool={tool}
          brush={brush}
          selection={selection}
          draftCable={draftCable}
          onSelect={setSelection}
          onApplyStatus={(target) => {
            mutateProject((prev) =>
              target.type === 'point'
                ? {
                    ...prev,
                    points: prev.points.map((p) =>
                      p.id === target.id && p.status !== brush ? { ...p, status: brush } : p
                    ),
                  }
                : {
                    ...prev,
                    cables: prev.cables.map((c) =>
                      c.id === target.id && c.status !== brush ? { ...c, status: brush } : c
                    ),
                  }
            );
          }}
          onAddPoint={(x, y) => {
            const np = {
              id: uid(),
              label: nextLabel(projectRef.current),
              x,
              y,
              status: brush,
              note: '',
            };
            mutateProject((prev) => ({ ...prev, points: prev.points.concat(np) }));
            setSelection({ type: 'point', id: np.id });
          }}
          onDraftCablePoint={(x, y) => setDraftCable((prev) => (prev ? prev.concat([[x, y]]) : [[x, y]]))}
          onFinishCable={finishCable}
          onDeleteItem={deleteSelectedItem}
          onBeginDragCommit={commitHistory}
          onMovePoint={(id, x, y) => {
            setProject((prev) => {
              const next = {
                ...prev,
                points: prev.points.map((p) => (p.id === id ? { ...p, x, y } : p)),
              };
              projectRef.current = next;
              return next;
            });
          }}
          onMoveSummary={(x, y) => {
            setProject((prev) => {
              const next = { ...prev, summary: { ...prev.summary, x, y } };
              projectRef.current = next;
              return next;
            });
          }}
          onEndDrag={scheduleAutoSave}
          onDropFile={(f) => void handleOpenFile(f)}
          onOpenLayoutClick={() => fileImgInputRef.current?.click()}
          onOpenJsonClick={() => fileJsonInputRef.current?.click()}
        />

        <SidebarInspector
          driveFolderId={driveFolderId}
          driveProjects={driveProjects}
          driveLoading={driveLoading}
          driveError={driveError}
          activeDriveFileId={activeDriveFileId}
          project={project}
          selection={selection}
          pointQuery={pointQuery}
          statusFilter={statusFilter}
          onPointQueryChange={setPointQuery}
          onStatusFilterChange={setStatusFilter}
          onRefreshDrive={() => void refreshDriveList()}
          onOpenDriveProject={(item) => void handleOpenDriveProject(item)}
          onRenameDriveProject={(item) => setRenameTarget(item)}
          onDeleteDriveProject={requestDeleteDriveProject}
          onManualChange={(k, field, val) =>
            mutateProject((prev) => applyManualOverride(prev, k, field, val))
          }
          onResetManual={() => mutateProject((prev) => ({ ...prev, manual: {} }))}
          onSelectPointFromList={(id, x, y) => {
            setSelection({ type: 'point', id });
            viewportRef.current?.zoomToPoint(x, y);
          }}
          onPointStatusChange={(id, status) =>
            mutateProject((prev) => ({
              ...prev,
              points: prev.points.map((p) => (p.id === id ? { ...p, status } : p)),
            }))
          }
          onBulkStatusChange={(status, ids) => {
            setConfirmState({
              title: 'Ubah status massal?',
              message: `Ubah status ${ids.length} titik CCTV yang sedang tampil menjadi ${STATUS_NAMES[status]}?`,
              confirmLabel: 'Ubah semua',
              onConfirm: () => {
                setConfirmState(null);
                const idSet = new Set(ids);
                mutateProject((prev) => ({
                  ...prev,
                  points: prev.points.map((p) => (idSet.has(p.id) ? { ...p, status } : p)),
                }));
              },
            });
          }}
          onUpdateSelected={(patch) => {
            if (!selection) return;
            mutateProject((prev) =>
              selection.type === 'point'
                ? {
                    ...prev,
                    points: prev.points.map((p) =>
                      p.id === selection.id
                        ? {
                            ...p,
                            ...(patch.label !== undefined ? { label: patch.label } : {}),
                            ...(patch.status !== undefined ? { status: patch.status } : {}),
                            ...(patch.note !== undefined ? { note: patch.note } : {}),
                          }
                        : p
                    ),
                  }
                : {
                    ...prev,
                    cables: prev.cables.map((c) =>
                      c.id === selection.id
                        ? {
                            ...c,
                            ...(patch.label !== undefined ? { label: patch.label } : {}),
                            ...(patch.status !== undefined ? { status: patch.status } : {}),
                            ...(patch.note !== undefined ? { note: patch.note } : {}),
                          }
                        : c
                    ),
                  }
            );
          }}
          onDeleteSelected={() => selection && deleteSelectedItem(selection)}
          onZoomToSelected={() => {
            if (!selection) return;
            if (selection.type === 'point') {
              const pt = project.points.find((p) => p.id === selection.id);
              if (pt) viewportRef.current?.zoomToPoint(pt.x, pt.y);
            } else {
              const cb = project.cables.find((c) => c.id === selection.id);
              if (cb && cb.pts[0]) viewportRef.current?.zoomToPoint(cb.pts[0][0], cb.pts[0][1]);
            }
          }}
          onLiveMarkerH={(h) => {
            setProject((prev) => {
              const next = { ...prev, marker: scaleMarkerH(prev.marker, h) };
              projectRef.current = next;
              return next;
            });
            scheduleAutoSave();
          }}
          onLiveFontRatio={(ratio) => {
            setProject((prev) => {
              const next = {
                ...prev,
                marker: { ...prev.marker, font: Math.max(3, Math.round(prev.marker.h * ratio)) },
              };
              projectRef.current = next;
              return next;
            });
            scheduleAutoSave();
          }}
          onLiveSummaryScale={(scale) => {
            setProject((prev) => {
              const next = { ...prev, summary: { ...prev.summary, scale } };
              projectRef.current = next;
              return next;
            });
            scheduleAutoSave();
          }}
          onUpdateSettings={(patch) => {
            mutateProject((prev) => {
              const next = { ...prev };
              if (patch.title !== undefined) next.title = patch.title;
              if (patch.prefix !== undefined) next.prefix = patch.prefix;
              if (patch.markerH !== undefined) next.marker = scaleMarkerH(prev.marker, patch.markerH);
              if (patch.markerFontRatio !== undefined) {
                next.marker = {
                  ...next.marker,
                  font: Math.max(3, Math.round(next.marker.h * patch.markerFontRatio)),
                };
              }
              if (patch.cableWidth !== undefined) next.cableWidth = patch.cableWidth;
              if (patch.legend) next.legend = { ...prev.legend, ...patch.legend };
              if (patch.summaryShow !== undefined) {
                next.summary = { ...next.summary, show: patch.summaryShow };
              }
              if (patch.summaryScale !== undefined) {
                next.summary = { ...next.summary, scale: patch.summaryScale };
              }
              if (patch.summaryPos && prev.imageW) {
                const { W, H } = getSummaryBoxMetrics(next);
                const m = Math.round(Math.min(prev.imageW, prev.imageH) * 0.02);
                const pos = patch.summaryPos;
                next.summary = {
                  ...next.summary,
                  show: true,
                  x: Math.round(pos[1] === 'l' ? m : prev.imageW - W - m),
                  y: Math.round(pos[0] === 't' ? m : prev.imageH - H - m),
                };
              }
              return next;
            });
          }}
        />
      </main>

      {/* Hidden File Inputs */}
      <input
        ref={fileImgInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleOpenFile(f);
        }}
      />
      <input
        ref={fileJsonInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openLocalJsonProject(f);
        }}
      />

      {/* Custom Modals */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        secondaryLabel={confirmState?.secondaryLabel}
        danger={confirmState?.danger}
        onConfirm={() => confirmState?.onConfirm()}
        onSecondary={confirmState?.onSecondary}
        onCancel={() => setConfirmState(null)}
      />

      <RenameDialog
        open={Boolean(renameTarget)}
        initialName={renameTarget?.sheetName || ''}
        onSave={(name) => renameTarget && handleRenameDriveProject(renameTarget, name)}
        onCancel={() => setRenameTarget(null)}
      />

      <ExportDialog
        open={exportOpen}
        project={project}
        onCancel={() => setExportOpen(false)}
        onExport={({ sizeKey, dpi, quality, filename }) => {
          setExportOpen(false);
          const im = viewportRef.current?.getBaseImage();
          if (!im) return;
          setBusyMsg('Membuat JPG resolusi tinggi…');
          void (async () => {
            try {
              const blob = await exportProjectJpg(project, im, sizeKey, dpi, quality);
              triggerDownload(blob, `${filename.replace(/\.jpe?g$/i, '') || 'export'}.jpg`);
              showToast('File JPG berhasil diekspor.');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal mengekspor JPG.', 'error');
            } finally {
              setBusyMsg(null);
            }
          })();
        }}
      />

      <PdfDialog
        open={Boolean(pdfDoc)}
        numPages={pdfDoc?.numPages || 1}
        onCancel={() => setPdfDoc(null)}
        onConfirm={(page, dpi) => {
          const doc = pdfDoc;
          setPdfDoc(null);
          if (!doc) return;
          setBusyMsg('Merender halaman PDF resolusi tinggi…');
          void (async () => {
            try {
              const blob = await renderPdfPageToBlob(doc, page, dpi);
              setBusyMsg(null);
              promptNewOrReplaceLayout(blob, pendingPdfName);
            } catch (err) {
              setBusyMsg(null);
              showToast(err instanceof Error ? err.message : 'Gagal merender PDF.', 'error');
            }
          })();
        }}
      />

      {/* Busy Overlay */}
      {busyMsg && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex flex-col items-center justify-center gap-3 text-white"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
          <p className="text-sm font-medium">{busyMsg}</p>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-md shadow-lg text-sm font-medium border ${
            toast.kind === 'error'
              ? 'bg-rose-700 text-white border-rose-800'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
