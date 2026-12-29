import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { FileText, Paperclip, Upload, X } from 'lucide-react';
import {
  ATTACHMENT_ACCEPT_ATTR,
  formatBytes,
  isImageContentType,
  MAX_ATTACHMENTS_PER_UPLOAD,
  validateAttachmentFile,
} from '../lib/attachments';

interface AttachmentPickerProps {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  enablePaste?: boolean;
}

export function AttachmentPicker({
  files,
  onChange,
  disabled = false,
  enablePaste = true,
}: AttachmentPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState('');

  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        url: isImageContentType(file.type) ? URL.createObjectURL(file) : null,
      })),
    [files],
  );

  useEffect(() => {
    return () => {
      for (const item of previews) {
        if (item.url) URL.revokeObjectURL(item.url);
      }
    };
  }, [previews]);

  const addFiles = (incoming: File[]) => {
    if (disabled || incoming.length === 0) return;
    setValidationError('');
    const next = [...files];
    let firstError = '';

    for (const file of incoming) {
      if (next.length >= MAX_ATTACHMENTS_PER_UPLOAD) {
        firstError = firstError || `Attach up to ${MAX_ATTACHMENTS_PER_UPLOAD} files when submitting.`;
        break;
      }
      const res = validateAttachmentFile(file);
      if (!res.ok) {
        firstError = firstError || res.error;
        continue;
      }
      next.push(file);
    }

    if (firstError) setValidationError(firstError);
    if (next.length !== files.length) {
      onChange(next);
    }
  };

  useEffect(() => {
    if (!enablePaste || disabled) return;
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
        addFiles(pasted);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files || []));
  };

  const removeAt = (idx: number) => {
    onChange(files.filter((_, i) => i !== idx));
    setValidationError('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-slate-500" />
          <span>Screenshots & files (optional)</span>
        </label>
        <span className="text-[11px] text-slate-500">Up to 10 MB each · PNG, JPG, WebP, GIF, PDF, TXT, CSV</span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border border-dashed px-3 py-3 text-center transition-colors ${
          dragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ATTACHMENT_ACCEPT_ATTR}
          multiple
          disabled={disabled}
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = '';
          }}
          className="hidden"
        />
        <button
          type="button"
          disabled={disabled || files.length >= MAX_ATTACHMENTS_PER_UPLOAD}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Choose files, drop here, or paste a screenshot</span>
        </button>
      </div>

      {validationError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          {validationError}
        </p>
      )}

      {previews.length > 0 && (
        <div className="space-y-1.5">
          {previews.map(({ file, url }, idx) => (
            <div
              key={`${file.name}-${file.size}-${idx}`}
              className="flex items-center justify-between gap-2.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {url ? (
                  <img
                    src={url}
                    alt={file.name}
                    className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4 text-slate-500" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800 truncate">{file.name}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">{formatBytes(file.size)}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeAt(idx)}
                aria-label={`Remove ${file.name}`}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
