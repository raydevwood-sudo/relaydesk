import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Download, ExternalLink, FileText, Loader2, Paperclip, Trash2, Upload, X } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { deleteTicketAttachment, uploadTicketAttachment } from '../lib/dataService';
import { formatFirestoreErrorInfo, OperationType } from '../lib/firestoreErrors';
import { shouldHandleEscape } from '../lib/keyboard';
import {
  ATTACHMENT_ACCEPT_ATTR,
  formatBytes,
  isImageContentType,
  isSafeHttpsUrl,
  validateAttachmentFile,
} from '../lib/attachments';
import { getTimestampMs } from '../lib/ticketList';
import type { Ticket, TicketAttachment } from '../lib/types';
import { formatRelativeTime } from './StatusText';

interface TicketAttachmentsProps {
  ticket: Ticket;
  userUid: string;
  userName: string;
  isAdmin: boolean;
  lockedForTier1: boolean;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function TicketAttachments({
  ticket,
  userUid,
  userName,
  isAdmin,
  lockedForTier1,
  onNotify,
}: TicketAttachmentsProps) {
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [previewItem, setPreviewItem] = useState<TicketAttachment | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const canModify = isAdmin || !lockedForTier1;

  useEffect(() => {
    setLoadError('');
    const colRef = collection(db, 'tickets', ticket.id, 'attachments');
    const q = isAdmin
      ? query(colRef, limit(50))
      : query(colRef, where('orgId', '==', ticket.orgId), limit(50));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TicketAttachment)
          .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
        setAttachments(list);
        setLoadError('');
      },
      (err) => {
        const info = formatFirestoreErrorInfo(
          err,
          OperationType.LIST,
          `tickets/${ticket.id}/attachments`,
        );
        console.error('Firestore Error: ', JSON.stringify(info));
        setLoadError(
          `Attachments are blocked by Firestore rules on database "${info.databaseId}". Publish the latest firestore.rules to that database.`,
        );
      },
    );
    return unsub;
  }, [ticket.id, ticket.orgId, isAdmin]);

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldHandleEscape(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setPreviewItem(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [previewItem]);

  const handleUploadFiles = async (fileList: File[]) => {
    if (!canModify || uploading || fileList.length === 0) return;
    setUploadError('');
    setUploading(true);
    let uploadedCount = 0;
    let firstError = '';

    try {
      for (const file of fileList) {
        const check = validateAttachmentFile(file);
        if (!check.ok) {
          firstError = firstError || check.error;
          continue;
        }
        try {
          await uploadTicketAttachment({
            ticket,
            file,
            uploadedBy: userUid,
            uploadedByName: userName,
          });
          uploadedCount += 1;
        } catch (err) {
          firstError = firstError || (err instanceof Error ? err.message : 'Upload failed.');
          // Stop early if bucket/rules are not configured yet
          if (firstError.includes('northamerica-northeast2') || firstError.includes('storage.rules')) {
            break;
          }
        }
      }

      if (firstError) {
        setUploadError(firstError);
        onNotify(firstError, 'error');
      } else if (uploadedCount > 0) {
        onNotify(
          `Uploaded ${uploadedCount} ${uploadedCount === 1 ? 'attachment' : 'attachments'}.`,
        );
      }
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    if (!canModify) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pasted: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            const ext = file.type.split('/')[1] || 'png';
            const named =
              file.name && file.name !== 'image.png'
                ? file
                : new File([file], `screenshot-${Date.now()}.${ext}`, { type: file.type });
            pasted.push(named);
          }
        }
      }
      if (pasted.length > 0) {
        void handleUploadFiles(pasted);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void handleUploadFiles(Array.from(e.dataTransfer.files || []));
  };

  const handleDelete = async (attachment: TicketAttachment) => {
    setDeletingId(attachment.id);
    try {
      await deleteTicketAttachment(attachment);
      setConfirmDeleteId(null);
      if (previewItem?.id === attachment.id) setPreviewItem(null);
      onNotify(`Removed ${attachment.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove attachment.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const imageAttachments = attachments.filter(
    (a) => isImageContentType(a.contentType) && isSafeHttpsUrl(a.downloadUrl),
  );
  const fileAttachments = attachments.filter((a) => !isImageContentType(a.contentType));

  return (
    <div
      onDragOver={(e) => {
        if (!canModify) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`pt-5 border-t border-slate-200 space-y-3 rounded-lg transition-colors ${
        dragging ? 'bg-blue-50/70 ring-1 ring-blue-300 p-2 -mx-2' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-slate-500" />
          <span>Attachments ({attachments.length})</span>
        </h3>

        {canModify && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT_ATTR}
              multiple
              disabled={uploading}
              onChange={(e) => {
                void handleUploadFiles(Array.from(e.target.files || []));
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Attach file</span>
                </>
              )}
            </button>
          </>
        )}
      </div>

      {loadError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {loadError}
        </p>
      )}

      {uploadError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {uploadError}
        </p>
      )}

      {attachments.length === 0 ? (
        <p className="text-xs text-slate-500">
          {canModify
            ? 'No screenshots or files yet. Attach, drop, or paste (Ctrl/Cmd+V) up to 10 MB per file.'
            : 'No attachments on this request.'}
        </p>
      ) : (
        <div className="space-y-3">
          {imageAttachments.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {imageAttachments.map((att) => {
                const canDelete = isAdmin || (canModify && att.uploadedBy === userUid);
                return (
                  <div
                    key={att.id}
                    className="group relative border border-slate-200 rounded-lg overflow-hidden bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewItem(att)}
                      className="block w-full text-left cursor-pointer"
                    >
                      <img
                        src={att.downloadUrl}
                        alt={att.name}
                        className="w-full h-24 object-cover"
                      />
                      <div className="px-2 py-1.5 bg-white border-t border-slate-100">
                        <p className="text-[11px] font-medium text-slate-800 truncate">{att.name}</p>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          {formatBytes(att.size)} · {formatRelativeTime(att.createdAt)}
                        </p>
                      </div>
                    </button>
                    {canDelete && (
                      <div className="absolute top-1.5 right-1.5">
                        {confirmDeleteId === att.id ? (
                          <div className="flex items-center gap-1 bg-white/95 border border-rose-200 rounded px-1.5 py-0.5 shadow-xs">
                            <button
                              type="button"
                              disabled={deletingId === att.id}
                              onClick={() => void handleDelete(att)}
                              className="text-[10px] font-semibold text-rose-700 cursor-pointer"
                            >
                              {deletingId === att.id ? '...' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[10px] text-slate-500 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(att.id)}
                            aria-label={`Remove ${att.name}`}
                            className="p-1 bg-white/90 hover:bg-white text-slate-600 hover:text-rose-700 rounded border border-slate-200 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {fileAttachments.length > 0 && (
            <div className="space-y-1.5">
              {fileAttachments.map((att) => {
                const canDelete = isAdmin || (canModify && att.uploadedBy === userUid);
                const safeHref = isSafeHttpsUrl(att.downloadUrl) ? att.downloadUrl : null;
                return (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 truncate">{att.name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums truncate">
                          {formatBytes(att.size)} · {att.uploadedByName} · {formatRelativeTime(att.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Download ${att.name}`}
                          className="p-1 text-slate-500 hover:text-blue-700 rounded"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {canDelete && (
                        confirmDeleteId === att.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === att.id}
                              onClick={() => void handleDelete(att)}
                              className="text-xs font-medium text-rose-700 cursor-pointer"
                            >
                              {deletingId === att.id ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(att.id)}
                            aria-label={`Remove ${att.name}`}
                            className="p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Inline lightbox preview for screenshots */}
      {previewItem && isSafeHttpsUrl(previewItem.downloadUrl) && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">{previewItem.name}</p>
                <p className="text-xs text-slate-500">
                  {formatBytes(previewItem.size)} · Uploaded by {previewItem.uploadedByName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewItem.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <span>Open full size</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-950/95 flex items-center justify-center overflow-auto">
              <img
                src={previewItem.downloadUrl}
                alt={previewItem.name}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
