import { useEffect } from 'react';
import { X } from 'lucide-react';
import { SHORTCUT_GROUPS, shouldHandleEscape } from '../lib/keyboard';

interface ShortcutsModalProps {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
}

export function ShortcutsModal({ open, isAdmin, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldHandleEscape(e)) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="shortcuts-title" className="text-base font-semibold text-slate-900">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => isAdmin || !item.operatorOnly);
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title} className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  {group.title}
                </h3>
                <ul className="divide-y divide-slate-100">
                  {visibleItems.map((item) => (
                    <li
                      key={item.description}
                      className="py-2 flex items-center justify-between gap-4 text-xs"
                    >
                      <span className="text-slate-700">{item.description}</span>
                      <span className="flex items-center gap-1 shrink-0">
                        {item.keys.map((k, idx) => (
                          <span key={`${k}-${idx}`} className="inline-flex items-center gap-1">
                            {idx > 0 && <span className="text-slate-400">+</span>}
                            <kbd className="px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded">
                              {k}
                            </kbd>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
