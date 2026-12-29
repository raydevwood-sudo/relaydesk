import { ArrowLeft, Plus } from 'lucide-react';
import type { ClientOrg, Project, Ticket } from '../lib/types';
import { isActiveTicket } from '../lib/ticketTriage';
import { formatRelativeTime, PriorityText, QueueText, StatusText } from './StatusText';

interface PortalViewProps {
  org?: ClientOrg;
  projects: Project[];
  tickets: Ticket[];
  isOperatorPreview: boolean;
  onExitPreview?: () => void;
  onSelectTicket: (ticket: Ticket) => void;
  onOpenNewTicket: () => void;
}

export function PortalView({
  org,
  projects,
  tickets,
  isOperatorPreview,
  onExitPreview,
  onSelectTicket,
  onOpenNewTicket,
}: PortalViewProps) {
  const openCount = tickets.filter((t) => isActiveTicket(t.status)).length;
  const inProgressCount = tickets.filter((t) => t.status === 'in_progress' || t.status === 'in_review').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length;
  const rejectedCount = tickets.filter((t) => t.status === 'rejected').length;

  return (
    <div className="space-y-6">
      {isOperatorPreview && onExitPreview && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
          <p className="text-xs text-blue-900">
            Previewing the isolated Tier 1 support portal for <span className="font-semibold">{org?.name || 'client org'}</span>. Only tickets and public updates belonging to this organization appear here.
          </p>
          <button
            type="button"
            onClick={onExitPreview}
            className="text-xs font-medium text-blue-800 hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Exit preview</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 border border-slate-200 bg-white rounded-xl divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Open tickets</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{openCount}</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">In progress</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-blue-700 tabular-nums">{inProgressCount}</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Resolved</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">{resolvedCount}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {org?.name || 'Your organization'} support tickets
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Real-time status updates across {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              {rejectedCount > 0 ? ` · ${rejectedCount} rejected` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="px-3.5 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New request</span>
          </button>
        </div>

        {tickets.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm text-slate-700 font-medium">No requests submitted yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Submit your first Tier 1 request to track its priority and engineering progress in real time.
            </p>
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="mt-4 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Submit first request
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Key</th>
                <th className="py-2.5 px-4">Summary</th>
                <th className="py-2.5 px-4">Queue</th>
                <th className="py-2.5 px-4">Priority</th>
                <th className="py-2.5 px-4">Live status</th>
                <th className="py-2.5 px-4 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {tickets.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => onSelectTicket(t)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{t.ticketKey}</td>
                  <td className="py-3 px-4 font-medium text-slate-900 max-w-md">
                    <div className="truncate">{t.title}</div>
                    {t.status === 'rejected' && t.rejectionReason && (
                      <div className="mt-0.5 text-xs font-normal text-rose-700 truncate">
                        Reason: {t.rejectionReason}
                        {t.duplicateOfKey ? ` (${t.duplicateOfKey})` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4"><QueueText queue={t.queue} /></td>
                  <td className="py-3 px-4"><PriorityText priority={t.priority} /></td>
                  <td className="py-3 px-4"><StatusText status={t.status} /></td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatRelativeTime(t.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
