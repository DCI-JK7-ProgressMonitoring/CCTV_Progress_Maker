export type StatusKey = 'biru' | 'ungu' | 'oranye' | 'hijau' | 'kuning' | 'merah';

export type ToolKey = 'status' | 'select' | 'add' | 'cable' | 'delete';

export interface MarkerConfig {
  h: number;
  font: number;
}

export interface SummaryConfig {
  show: boolean;
  x: number;
  y: number;
  scale: number;
}

export interface ManualOverride {
  t?: number;
  a?: number;
  d?: number;
}

export interface PointItem {
  id: string;
  label: string;
  x: number;
  y: number;
  status: StatusKey;
  note?: string;
}

export interface CableItem {
  id: string;
  label: string;
  status: StatusKey;
  note?: string;
  pts: [number, number][];
}

export interface ProjectData {
  version: number;
  title: string;
  sheetName?: string;
  imageName: string;
  imageW: number;
  imageH: number;
  prefix: string;
  marker: MarkerConfig;
  cableWidth: number;
  legend: Record<StatusKey, string>;
  summary: SummaryConfig;
  manual: Partial<Record<StatusKey, ManualOverride>>;
  points: PointItem[];
  cables: CableItem[];
  driveImageFileId?: string;
  driveImageMimeType?: string;
  updatedAt?: string;
}

export interface Selection {
  type: 'point' | 'cable';
  id: string;
}

export interface DriveProjectSummary {
  fileId: string;
  name: string;
  sheetName: string;
  modifiedTime: string;
  driveImageFileId?: string;
  driveImageMimeType?: string;
  pointCount?: number;
  cameraPct?: number;
}

export type SyncState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: string }
  | { status: 'dirty' }
  | { status: 'error'; message: string };
