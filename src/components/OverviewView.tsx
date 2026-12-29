import { useMemo, useState } from 'react';
import { ArrowRight, Copy, Plus } from 'lucide-react';
import { getProjectOrgIds } from '../lib/dataService';
import { buildDuplicateMap, findDashboardDuplicatePairs } from '../lib/duplicateDetection';
import { isActiveTicket, isClosedOrRejected } from '../lib/ticketTriage';
import type { ClientOrg, Project, Ticket } from '../lib/types';
import { formatRelativeTime, PriorityText, QueueText, StatusText } from './StatusText';

interface OverviewViewProps {
  orgs: ClientOrg[];
  projects: Project[];
  tickets: Ticket[];
  loading: boolean;
  onSelectProject: (projectId: string) => void;
  onSelectTicket: (ticket: Ticket) => void;
  onOpenNewTicket: () => void;
  onSeedWorkspace: () => void;
  seeding: boolean;
  onGoToBoard: () => void;
  onGoToDuplicates?: () => void;
}

export function OverviewView({
  orgs,
  projects,
  tickets,
  loading,
  onSelectProject,
  onSelectTicket,
  onOpenNewTicket,
  onSeedWorkspace,
  seeding,
  onGoToBoard,
  onGoToDuplicates,
}: OverviewViewProps) {
  const openCount = tickets.filter((t) => isActiveTicket(t.status)).length;
  const fixQueueCount = tickets.filter((t) => t.queue === 'fix-queue' && !isClosedOrRejected(t.status)).length;
  const urgentCount = tickets.filter((t) => t.priority === 'urgent' && !isClosedOrRejected(t.status)).length;
  const syncedCount = tickets.filter((t) => t.gitSyncState === 'synced').length;

  const duplicatePairs = useMemo(() => findDashboardDuplicatePairs(tickets), [tickets]);
  const duplicateTicketCount = useMemo(() => buildDuplicateMap(duplicatePairs).size, [duplicatePairs]);
  const hasCrossOrgDuplicate = useMemo(
    () => duplicatePairs.some((pair) => !pair.sameOrg),
    [duplicatePairs],
  );
  const orgNameById = useMemo(
    () => new Map(orgs.map((o) => [o.id, o.name])),
    [orgs],
  );

  const [recentFilter, setRecentFilter] = useState<'active' | 'all' | 'rejected'>('active');

  const rejectedCount = tickets.filter((t) => t.status === 'rejected').length;
  const recentTickets = useMemo(() => {
    const matching = tickets.filter((t) => {
      if (recentFilter === 'active') return !isClosedOrRejected(t.status);
      if (recentFilter === 'rejected') return t.status === 'rejected';
      return true;
    });
    return matching.slice(0, 6);
  }, [tickets, recentFilter]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (orgs.length === 0 && projects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl">
        <h2 className="text-xl font-semibold text-slate-900">Your RelayDesk workspace is ready</h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Start with a blank slate by creating your first client organization and project under Client Orgs, or load a compact starter set (2 client orgs, 2 projects, 4 sample tickets, and Auto-Router config) to explore the workflow right away.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedWorkspace}
            className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {seeding ? 'Loading starter data...' : 'Load starter workspace'}
          </button>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="px-4 py-2 text-sm font-medium border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            Create blank request
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Unified KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Active requests</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{openCount}</p>
          {duplicatePairs.length > 0 ? (
            <a
              href="#possible-duplicates"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline tabular-nums"
            >
              <Copy className="w-3 h-3 shrink-0" />
              <span>
                {duplicatePairs.length} possible dup {duplicatePairs.length === 1 ? 'pair' : 'pairs'} ({duplicateTicketCount} tickets)
              </span>
            </a>
          ) : (
            <p className="mt-1 text-xs text-slate-500 tabular-nums">{tickets.length} total recorded</p>
          )}
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Fix queue</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{fixQueueCount}</p>
          <p className="mt-1 text-xs text-slate-500">Queued for active fixes</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Urgent open</p>
          <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${urgentCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {urgentCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Requires immediate triage</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Synced with Git</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{syncedCount}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">Across {projects.length} projects</p>
        </div>
      </div>

      {/* Possible Duplicates Review */}
      {duplicatePairs.length > 0 && (
        <section id="possible-duplicates" className="scroll-mt-20">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Copy className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Possible duplicates to review ({duplicatePairs.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {hasCrossOrgDuplicate
                  ? 'Cross-org matches never expose the other org’s ticket key when rejected.'
                  : 'Similar active tickets in the same project based on title and description overlap.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToDuplicates || onGoToBoard}
              className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Filter on board</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {duplicatePairs.slice(0, 8).map((pair) => {
              const orgA = orgNameById.get(pair.a.orgId) || pair.a.orgId;
              const orgB = orgNameById.get(pair.b.orgId) || pair.b.orgId;
              return (
                <div key={pair.id} className="px-4 py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-medium ${pair.confidence === 'high' ? 'text-amber-800' : 'text-slate-700'}`}>
                        {pair.confidence === 'high' ? 'High overlap' : 'Likely match'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className={pair.sameOrg ? 'text-slate-600' : 'text-amber-800 font-medium'}>
                        {pair.sameOrg ? 'Same org' : 'Cross-org'}
                      </span>
                      {pair.sharedTerms.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            Shared: {pair.sharedTerms.join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-2">
                    {[
                      { ticket: pair.a, orgName: orgA },
                      { ticket: pair.b, orgName: orgB },
                    ].map(({ ticket, orgName }) => (
                      <button
                        key={ticket.id}
                        type="button"
                        onClick={() => onSelectTicket(ticket)}
                        className="text-left px-3 py-2 border border-slate-200 rounded-lg hover:border-amber-400 hover:bg-amber-50/40 transition-colors cursor-pointer min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-mono font-medium text-slate-700">{ticket.ticketKey}</span>
                          <span className="truncate">{orgName}</span>
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-slate-900 truncate">{ticket.title}</p>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {duplicatePairs.length > 8 && (
              <div className="px-4 py-2.5 bg-amber-50/50 text-xs text-amber-900">
                Showing 8 of {duplicatePairs.length} possible duplicate pairs. Open the board and filter by Possible duplicates to review all.
              </div>
            )}
          </div>
        </section>
      )}

      {/* Unified Cross-Project Drill-Down Table */}
      <section>
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 className="text-base font-semibold text-slate-900">Projects across client organizations</h2>
          <button
            type="button"
            onClick={onGoToBoard}
            className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>Open unified board</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Project</th>
                <th className="py-2.5 px-4">Client org</th>
                <th className="py-2.5 px-4">Git binding</th>
                <th className="py-2.5 px-4 text-right">Intake</th>
                <th className="py-2.5 px-4 text-right">Fix Queue</th>
                <th className="py-2.5 px-4 text-right">Backlog</th>
                <th className="py-2.5 px-4 text-right">Urgent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-xs text-slate-500">
                    No projects added yet. Create one under Client Orgs.
                  </td>
                </tr>
              ) : (
                projects.map((p) => {
                  const assignedOrgs = getProjectOrgIds(p)
                    .map((id) => orgs.find((o) => o.id === id)?.name || id);
                  const orgLabel =
                    assignedOrgs.length === 0
                      ? 'Unassigned'
                      : assignedOrgs.length === 1
                        ? assignedOrgs[0]
                        : `Shared (${assignedOrgs.length} orgs)`;
                  const pt = tickets.filter((t) => t.projectId === p.id && !isClosedOrRejected(t.status));
                  const intake = pt.filter((t) => t.queue === 'intake').length;
                  const fix = pt.filter((t) => t.queue === 'fix-queue').length;
                  const backlog = pt.filter((t) => t.queue === 'backlog').length;
                  const urgent = pt.filter((t) => t.priority === 'urgent').length;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onSelectProject(p.id)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <span className="font-mono text-xs text-slate-500 mr-2">{p.key}</span>
                        {p.name}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600" title={assignedOrgs.join(', ')}>
                        {orgLabel}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500">
                        {p.gitProvider === 'none'
                          ? 'Unlinked'
                          : p.gitRepo
                            ? `${p.gitProvider}:${p.gitRepo}`
                            : `${p.gitProvider} (set repo)`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">{intake}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 font-medium tabular-nums">{fix}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">{backlog}</td>
                      <td className={`py-3 px-4 text-right font-mono text-xs tabular-nums ${urgent > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}`}>
                        {urgent}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Support Requests */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900">Recent requests</h2>
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-lg text-xs">
              {(
                [
                  { id: 'active', label: `Active (${tickets.filter((t) => !isClosedOrRejected(t.status)).length})` },
                  { id: 'all', label: `All (${tickets.length})` },
                  ...(rejectedCount > 0
                    ? [{ id: 'rejected', label: `Rejected (${rejectedCount})` }]
                    : []),
                ] as Array<{ id: 'active' | 'all' | 'rejected'; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRecentFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    recentFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New request</span>
          </button>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          {recentTickets.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <p className="text-sm text-slate-600">
                {recentFilter === 'active' && tickets.length > 0
                  ? 'No active support requests right now.'
                  : recentFilter === 'rejected'
                    ? 'No rejected support requests.'
                    : 'No support requests logged yet.'}
              </p>
              {tickets.length === 0 && (
                <button
                  type="button"
                  onClick={onOpenNewTicket}
                  className="mt-3 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  Log first request
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Ticket</th>
                  <th className="py-2.5 px-4">Summary</th>
                  <th className="py-2.5 px-4">Queue</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentTickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTicket(t)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{t.ticketKey}</td>
                    <td className="py-2.5 px-4 text-slate-900 font-medium max-w-md truncate">{t.title}</td>
                    <td className="py-2.5 px-4">
                      {isClosedOrRejected(t.status) ? (
                        <span className="text-xs text-slate-400">—</span>
                      ) : (
                        <QueueText queue={t.queue} />
                      )}
                    </td>
                    <td className="py-2.5 px-4"><PriorityText priority={t.priority} /></td>
                    <td className="py-2.5 px-4"><StatusText status={t.status} /></td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(t.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
