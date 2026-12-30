export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_ATTACHMENTS_PER_UPLOAD = 5;

export const ALLOWED_ATTACHMENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
] as const;

export type AllowedAttachmentType = (typeof ALLOWED_ATTACHMENT_TYPES)[number];

export const ATTACHMENT_ACCEPT_ATTR = ALLOWED_ATTACHMENT_TYPES.join(',');

const ALLOWED_TYPE_SET = new Set<string>(ALLOWED_ATTACHMENT_TYPES);

export function isImageContentType(contentType: string): boolean {
  return contentType.startsWith('image/');
}

export function sanitizeAttachmentFilename(rawName: string, maxLen: number = 120): string {
  const base = rawName.split(/[\\/]/).pop() || 'attachment';
  const cleaned = base
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '');
  if (!cleaned) return 'attachment';
  if (cleaned.length <= maxLen) return cleaned;
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx > 0 && cleaned.length - dotIdx <= 12) {
    const ext = cleaned.slice(dotIdx);
    const stem = cleaned.slice(0, maxLen - ext.length);
    return `${stem || 'file'}${ext}`;
  }
  return cleaned.slice(0, maxLen);
}

export function buildAttachmentStoragePath(params: {
  orgId: string;
  ticketId: string;
  attachmentId: string;
  fileName: string;
}): string {
  const safeOrg = params.orgId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeTicket = params.ticketId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeAttachment = params.attachmentId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeFile = sanitizeAttachmentFilename(params.fileName);
  return `orgs/${safeOrg}/tickets/${safeTicket}/${safeAttachment}-${safeFile}`;
}

export function validateAttachmentFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  const displayName = file.name || 'file';
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: `"${displayName}" is empty.` };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `"${displayName}" exceeds the ${formatBytes(MAX_ATTACHMENT_BYTES)} limit.`,
    };
  }
  if (!ALLOWED_TYPE_SET.has(file.type)) {
    return {
      ok: false,
      error: `"${displayName}" uses an unsupported file type. Upload PNG, JPG, WebP, GIF, PDF, TXT, or CSV.`,
    };
  }
  return { ok: true };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
}

const SAFE_POCKETBASE_FILE_PATH = /^\/pb\/api\/files\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+(\?[a-zA-Z0-9_=&%-]*)?$/;

export function isSafeHttpsUrl(raw: string): boolean {
  if (!raw) return false;
  if (SAFE_POCKETBASE_FILE_PATH.test(raw) && !raw.includes('..')) {
    return true;
  }
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

export function mapStorageErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : '';

  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return 'Firebase Storage bucket is not initialized yet. Enable Storage in northamerica-northeast2 (Toronto) inside the Firebase Console.';
  }
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return 'Upload blocked by Storage security rules. Publish storage.rules in Firebase Console -> Storage -> Rules.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota exceeded for this project.';
  }
  if (code === 'storage/retry-limit-exceeded') {
    return 'Upload timed out. Check that Firebase Storage is enabled in northamerica-northeast2 (Toronto) and try again.';
  }
  if (code === 'storage/canceled') {
    return 'Upload canceled.';
  }
  return message || 'Unable to upload attachment right now.';
}
