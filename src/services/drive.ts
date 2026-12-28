import type { DriveProjectSummary, ProjectData } from '../types/project';
import {
  counts,
  getSheetName,
  mergeProject,
  sanitizeBaseName,
} from '../utils/projectLogic';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
export const DRIVE_FOLDER_NAME = 'CCTV Progress Marker';
const APP_TAG = 'cctv-progress-marker';

export class DriveAuthError extends Error {
  constructor(message = 'Sesi Google Drive berakhir. Silakan masuk kembali.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

async function driveFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    let detail = `Gagal terhubung ke Google Drive (${res.status})`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) detail = json.error.message;
    } catch {
      // ignore non-json error bodies
    }
    throw new DriveApiError(detail, res.status);
  }
  return res;
}

export async function ensureAppFolder(token: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=10`,
    token
  );
  const data = (await res.json()) as { files?: { id: string; name: string }[] };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id,name`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { app: APP_TAG, kind: 'root-folder' },
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

interface RawDriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export async function listDriveProjects(
  token: string,
  folderId: string
): Promise<DriveProjectSummary[]> {
  const q = encodeURIComponent(
    `'${folderId}' in parents and trashed = false and name contains '.cctv.json'`
  );
  const fields = encodeURIComponent(
    'files(id,name,modifiedTime,appProperties)'
  );
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=100`,
    token
  );
  const data = (await res.json()) as { files?: RawDriveFile[] };
  return (data.files || []).map((f) => {
    const ap = f.appProperties || {};
    return {
      fileId: f.id,
      name: f.name,
      sheetName: ap.sheetName || f.name.replace(/\.cctv\.json$/i, ''),
      modifiedTime: f.modifiedTime || new Date().toISOString(),
      driveImageFileId: ap.imageFileId || undefined,
      driveImageMimeType: ap.imageMimeType || undefined,
      pointCount: ap.pointCount ? Number(ap.pointCount) : 0,
      cameraPct: ap.cameraPct ? Number(ap.cameraPct) : 0,
    };
  });
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: Blob | string,
  contentType: string
): { body: Blob; boundary: string } {
  const boundary = `cctv_${Math.random().toString(36).slice(2, 12)}`;
  const metaPart =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const endPart = `\r\n--${boundary}--`;
  const body = new Blob([metaPart, content, endPart], {
    type: `multipart/related; boundary=${boundary}`,
  });
  return { body, boundary };
}

function buildAppProps(project: ProjectData, imageFileId?: string, imageMime?: string) {
  const c = counts(project.points);
  const n = project.points.length;
  const pct = n ? Math.round((c.biru / n) * 100) : 0;
  return {
    app: APP_TAG,
    kind: 'project',
    sheetName: getSheetName(project).slice(0, 110),
    pointCount: String(n),
    cameraPct: String(pct),
    ...(imageFileId ? { imageFileId } : {}),
    ...(imageMime ? { imageMimeType: imageMime } : {}),
  };
}

export async function uploadLayoutImage(
  token: string,
  folderId: string,
  blob: Blob,
  imageName: string,
  existingImageFileId?: string
): Promise<{ fileId: string; mimeType: string }> {
  const mimeType = blob.type || 'image/jpeg';
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const safeName = `${sanitizeBaseName(imageName)}__layout.${ext}`;

  if (existingImageFileId) {
    const { body, boundary } = buildMultipartBody(
      { name: safeName },
      blob,
      mimeType
    );
    const res = await driveFetch(
      `${DRIVE_UPLOAD_API}/files/${existingImageFileId}?uploadType=multipart&fields=id,mimeType`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      }
    );
    const updated = (await res.json()) as { id: string; mimeType?: string };
    return { fileId: updated.id, mimeType: updated.mimeType || mimeType };
  }

  const { body, boundary } = buildMultipartBody(
    {
      name: safeName,
      parents: [folderId],
      appProperties: { app: APP_TAG, kind: 'layout-image' },
    },
    blob,
    mimeType
  );
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,mimeType`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  const created = (await res.json()) as { id: string; mimeType?: string };
  return { fileId: created.id, mimeType: created.mimeType || mimeType };
}

export async function createDriveProject(
  token: string,
  folderId: string,
  project: ProjectData,
  imageBlob?: Blob | null
): Promise<{ fileId: string; project: ProjectData; modifiedTime: string }> {
  let nextProject: ProjectData = {
    ...project,
    updatedAt: new Date().toISOString(),
  };

  if (imageBlob) {
    const uploaded = await uploadLayoutImage(
      token,
      folderId,
      imageBlob,
      project.imageName || getSheetName(project)
    );
    nextProject = {
      ...nextProject,
      driveImageFileId: uploaded.fileId,
      driveImageMimeType: uploaded.mimeType,
    };
  }

  const fileName = `${sanitizeBaseName(getSheetName(nextProject))}.cctv.json`;
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
    appProperties: buildAppProps(
      nextProject,
      nextProject.driveImageFileId,
      nextProject.driveImageMimeType
    ),
  };

  const { body, boundary } = buildMultipartBody(
    metadata,
    JSON.stringify(nextProject),
    'application/json'
  );
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  const created = (await res.json()) as { id: string; modifiedTime?: string };
  return {
    fileId: created.id,
    project: nextProject,
    modifiedTime: created.modifiedTime || new Date().toISOString(),
  };
}

export async function updateDriveProject(
  token: string,
  fileId: string,
  project: ProjectData
): Promise<{ modifiedTime: string; updatedAt: string }> {
  const updatedAt = new Date().toISOString();
  const payload: ProjectData = { ...project, updatedAt };
  const fileName = `${sanitizeBaseName(getSheetName(payload))}.cctv.json`;
  const metadata = {
    name: fileName,
    appProperties: buildAppProps(
      payload,
      payload.driveImageFileId,
      payload.driveImageMimeType
    ),
  };

  const { body, boundary } = buildMultipartBody(
    metadata,
    JSON.stringify(payload),
    'application/json'
  );
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files/${fileId}?uploadType=multipart&fields=id,modifiedTime`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  const updated = (await res.json()) as { modifiedTime?: string };
  return {
    modifiedTime: updated.modifiedTime || updatedAt,
    updatedAt,
  };
}

export async function downloadDriveProject(
  token: string,
  fileId: string
): Promise<{ project: ProjectData; embeddedImageDataUrl?: string }> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  const raw = (await res.json()) as Partial<ProjectData> &
    Record<string, unknown> & { image?: string };
  const embedded = typeof raw.image === 'string' ? raw.image : undefined;
  delete raw.image;
  return {
    project: mergeProject(raw),
    embeddedImageDataUrl: embedded,
  };
}

export async function downloadDriveFileBlob(
  token: string,
  fileId: string
): Promise<Blob> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  return res.blob();
}

export async function deleteDriveProject(
  token: string,
  fileId: string,
  imageFileId?: string
): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${fileId}`, token, {
    method: 'DELETE',
  });
  if (imageFileId) {
    try {
      await driveFetch(`${DRIVE_API}/files/${imageFileId}`, token, {
        method: 'DELETE',
      });
    } catch (err) {
      // Ignore missing image file if user already deleted it directly in Drive
      if (err instanceof DriveAuthError) throw err;
    }
  }
}
