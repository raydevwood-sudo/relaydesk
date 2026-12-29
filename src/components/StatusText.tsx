import {
  PRIORITY_LABELS,
  QUEUE_LABELS,
  STATUS_LABELS,
  type TicketPriority,
  type TicketQueue,
  type TicketStatus,
} from '../lib/types';

export function PriorityText({ priority }: { priority: TicketPriority }) {
  const color =
    priority === 'urgent'
      ? 'text-red-700 font-semibold'
      : priority === 'high'
        ? 'text-amber-700 font-medium'
        : priority === 'medium'
          ? 'text-slate-700'
          : 'text-slate-500';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{PRIORITY_LABELS[priority]}</span>;
}

export function StatusText({ status }: { status: TicketStatus }) {
  const color =
    status === 'rejected'
      ? 'text-rose-700 font-medium'
      : status === 'resolved' || status === 'closed'
        ? 'text-emerald-700 font-medium'
        : status === 'in_progress' || status === 'in_review'
          ? 'text-blue-700 font-medium'
          : status === 'triaged'
            ? 'text-amber-700 font-medium'
            : 'text-slate-700 font-medium';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{STATUS_LABELS[status]}</span>;
}

export function QueueText({ queue }: { queue: TicketQueue }) {
  return <span className="text-xs text-slate-600 whitespace-nowrap">{QUEUE_LABELS[queue]}</span>;
}

export function formatRelativeTime(dateInput?: { toDate?: () => Date } | Date | string | null): string {
  if (!dateInput) return 'just now';
  const date =
    typeof dateInput === 'string'
      ? new Date(dateInput)
      : dateInput instanceof Date
        ? dateInput
        : typeof dateInput.toDate === 'function'
          ? dateInput.toDate()
          : null;
  if (!date || Number.isNaN(date.getTime())) return 'just now';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}
