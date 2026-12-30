import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Copy, GitPullRequest, Loader2, Plus, RefreshCw, Search, X } from 'lucide-react';
import type { ClientOrg, PluginConfig, Project, Ticket, TicketPriority, TicketQueue } from '../lib/types';
import { getBackend } from '../lib/backend';
import { getReporterEmailForAdmin, updateTicketOperator } from '../lib/dataService';
import {
  buildDuplicateMap,
  findDashboardDuplicatePairs,
  type TicketDuplicateSummary,
} from '../lib/duplicateDetection';
import { getEnabledGitSyncProviders, type GitSyncProviderId } from '../lib/gitSyncPlugins';
import { isTypingTarget } from '../lib/keyboard';
import {
  getSelectionState,
  pruneSelection,
  toggleRangeSelection,
  toggleSelectAllVisible,
  toggleSelection,
} from '../lib/selection';
import { isClosedOrRejected } from '../lib/ticketTriage';
import { pluginRegistry } from '../plugins';
import { formatRelativeTime, PriorityText, QueueText, StatusText } from './StatusText';

export type BoardStatusFilter = 'active' | 'duplicates' | 'all' | 'rejected';

interface BoardViewProps {
  orgs: ClientOrg[];
  projects: Project[];
  tickets: Ticket[];
  pluginConfigs: Record<string, PluginConfig>;
  selectedProjectId: string;
  onChangeProjectFilter: (projectId: string) => void;
  statusFilter?: BoardStatusFilter;
  onChangeStatusFilter?: (filter: BoardStatusFilter) => void;
  onSelectTicket: (ticket: Ticket) => void;
  onOpenNewTicket: () => void;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  focusSearchTrigger?: number;
  disableShortcuts?: boolean;
  onVisibleIdsChange?: (ids: string[]) => void;
}

const COLUMNS: { key: TicketQueue; label: string; description: string }[] = [
  { key: 'intake', label: 'Intake', description: 'New Tier 1 requests awaiting triage' },
  { key: 'fix-queue', label: 'Fix Queue', description: 'Prioritized bugs and incidents' },
  { key: 'backlog', label: 'Backlog', description: 'Planned enhancements and follow-ups' },
];

type SyncProviderId = GitSyncProviderId;

export function BoardView({
  orgs,
  projects,
  tickets,
  pluginConfigs,
  selectedProjectId,
  onChangeProjectFilter,
  statusFilter: controlledStatusFilter,
  onChangeStatusFilter,
  onSelectTicket,
  onOpenNewTicket,
  isAdmin,
  onNotify,
  focusSearchTrigger = 0,
  disableShortcuts = false,
  onVisibleIdsChange,
}: BoardViewProps) {
  const [layout, setLayout] = useState<'board' | 'table'>('board');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');
  const [internalStatusFilter, setInternalStatusFilter] = useState<BoardStatusFilter>('active');
  const statusFilter = controlledStatusFilter ?? internalStatusFilter;
  const setStatusFilter = onChangeStatusFilter ?? setInternalStatusFilter;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncingProvider, setSyncingProvider] = useState<SyncProviderId | 'github-pull' | null>(null);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastClickedIdRef = useRef<string | null>(null);
  const lastShiftRef = useRef(false);

  const gitSync = useMemo(
    () => getEnabledGitSyncProviders(pluginConfigs),
    [pluginConfigs],
  );

  const duplicateMap = useMemo(() => {
    if (!isAdmin) return new Map<string, TicketDuplicateSummary>();
    return buildDuplicateMap(findDashboardDuplicatePairs(tickets));
  }, [tickets, isAdmin]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (statusFilter === 'active' && isClosedOrRejected(t.status)) return false;
      if (statusFilter === 'duplicates' && !duplicateMap.has(t.id)) return false;
      if (statusFilter === 'rejected' && t.status !== 'rejected') return false;
      if (q && !`${t.ticketKey} ${t.title} ${t.reporterName} ${t.labels.join(' ')} ${t.rejectionReason || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tickets, selectedProjectId, priorityFilter, statusFilter, search, duplicateMap]);

  const visibleIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const selection = useMemo(
    () => getSelectionState(selectedIds, visibleIds),
    [selectedIds, visibleIds],
  );
  const selectedIdSet = useMemo(
    () => new Set(selection.visibleSelectedIds),
    [selection.visibleSelectedIds],
  );
  const visibleSelectedTickets = useMemo(
    () => filtered.filter((t) => selectedIdSet.has(t.id)),
    [filtered, selectedIdSet],
  );
  const selectedLinkedGitHubTickets = useMemo(
    () => visibleSelectedTickets.filter((t) => t.gitProvider === 'github' && t.gitIssueNumber > 0),
    [visibleSelectedTickets],
  );

  useEffect(() => {
    setSelectedIds((prev) => pruneSelection(prev, tickets.map((t) => t.id)));
  }, [tickets]);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selection.someSelected;
    }
  }, [selection.someSelected, layout, selection.visibleCount]);

  useEffect(() => {
    onVisibleIdsChange?.(visibleIds);
  }, [visibleIds, onVisibleIdsChange]);

  useEffect(() => {
    if (focusSearchTrigger > 0) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [focusSearchTrigger]);

  useEffect(() => {
    if (!isAdmin || disableShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        setLayout((prev) => (prev === 'board' ? 'table' : 'board'));
      } else if (key === 'd') {
        e.preventDefault();
        setStatusFilter(statusFilter === 'duplicates' ? 'active' : 'duplicates');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin, disableShortcuts, statusFilter, setStatusFilter]);

  const handleToggleOne = (id: string, useRange = false) => {
    setSelectedIds((prev) =>
      useRange
        ? toggleRangeSelection(prev, visibleIds, lastClickedIdRef.current, id)
        : toggleSelection(prev, id),
    );
    lastClickedIdRef.current = id;
    lastShiftRef.current = false;
  };

  const handleToggleAllVisible = () => {
    setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const moveQueue = async (ticket: Ticket, nextQueue: TicketQueue) => {
    try {
      await updateTicketOperator(ticket.id, {
        queue: nextQueue,
        status: ticket.status === 'open' && nextQueue !== 'intake' ? 'triaged' : ticket.status,
      });
      onNotify(`Moved ${ticket.ticketKey} to ${nextQueue}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to move ticket.', 'error');
    }
  };

  const handleBulkSync = async (providerId: SyncProviderId) => {
    if (visibleSelectedTickets.length === 0 || syncingProvider) return;
    const token = await getBackend().getAuthToken();
    if (!token) {
      onNotify('Sign in again before syncing issues.', 'error');
      return;
    }
    const providerLabel = providerId === 'github-sync' ? 'GitHub' : 'GitLab';
    const cfg = pluginConfigs[providerId];
    if (!cfg) {
      onNotify(`Configure the ${providerLabel} Sync plugin in Plugins first.`, 'error');
      return;
    }
    if (!cfg.enabled) {
      onNotify(`Enable the ${providerLabel} Sync plugin in Plugins first.`, 'error');
      return;
    }

    setSyncingProvider(providerId);
    setSyncProgress({ done: 0, total: visibleSelectedTickets.length });

    let syncedCount = 0;
    const failedIds: string[] = [];
    let firstError = '';
    const reporterEmailCache = new Map<string, string>();
    let stoppedUnconfigured = false;

    try {
      for (let i = 0; i < visibleSelectedTickets.length; i += 1) {
        const ticket = visibleSelectedTickets[i];
        const project = projects.find((p) => p.id === ticket.projectId);
        const org = orgs.find((o) => o.id === ticket.orgId);

        let reporterEmail = reporterEmailCache.get(ticket.reporterUid);
        if (reporterEmail === undefined) {
          reporterEmail = await getReporterEmailForAdmin(ticket.reporterUid);
          reporterEmailCache.set(ticket.reporterUid, reporterEmail);
        }

        try {
          const result = await pluginRegistry.pushToProvider(providerId, ticket, token, cfg, project, {
            orgName: org?.name || ticket.orgId,
            orgSlug: org?.slug || ticket.orgId,
            reporterEmail,
          });

          if (!result.configured && !result.error) {
            stoppedUnconfigured = true;
            onNotify(
              result.message || `${providerLabel} server token not configured yet. Add it in Settings -> Secrets.`,
              'error',
            );
            for (let j = i; j < visibleSelectedTickets.length; j += 1) {
              failedIds.push(visibleSelectedTickets[j].id);
            }
            break;
          }

          if (result.error) {
            failedIds.push(ticket.id);
            if (!firstError) firstError = `${ticket.ticketKey}: ${result.error}`;
          } else if (result.synced && result.issueNumber && result.issueUrl) {
            await updateTicketOperator(ticket.id, {
              gitProvider: result.provider || (providerId === 'github-sync' ? 'github' : 'gitlab'),
              gitIssueNumber: result.issueNumber,
              gitIssueUrl: result.issueUrl,
              gitSyncState: 'synced',
            });
            syncedCount += 1;
          } else {
            failedIds.push(ticket.id);
            if (!firstError) firstError = `${ticket.ticketKey}: Unexpected sync response.`;
          }
        } catch (err) {
          failedIds.push(ticket.id);
          if (!firstError) {
            firstError = `${ticket.ticketKey}: ${err instanceof Error ? err.message : 'Sync failed.'}`;
          }
        }

        setSyncProgress({ done: i + 1, total: visibleSelectedTickets.length });
      }

      if (!stoppedUnconfigured) {
        if (failedIds.length === 0) {
          onNotify(
            `Synced ${syncedCount} ${syncedCount === 1 ? 'issue' : 'issues'} to ${providerLabel}.`,
          );
          setSelectedIds([]);
        } else {
          const summary =
            syncedCount > 0
              ? `Synced ${syncedCount}, failed ${failedIds.length} on ${providerLabel}. ${firstError}`
              : `Could not sync ${failedIds.length} ${failedIds.length === 1 ? 'issue' : 'issues'}. ${firstError}`;
          onNotify(summary, 'error');
          setSelectedIds(failedIds);
        }
      } else {
        setSelectedIds(failedIds);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk sync failed.', 'error');
    } finally {
      setSyncingProvider(null);
      setSyncProgress(null);
    }
  };

  const handleBulkPullGitHub = async () => {
    if (selectedLinkedGitHubTickets.length === 0 || syncingProvider) return;
    const token = await getBackend().getAuthToken();
    if (!token) {
      onNotify('Sign in again before pulling GitHub statuses.', 'error');
      return;
    }
    const cfg = pluginConfigs['github-sync'];
    if (!cfg || !cfg.enabled) {
      onNotify('Enable the GitHub Issues Sync plugin in Plugins first.', 'error');
      return;
    }

    setSyncingProvider('github-pull');
    setSyncProgress({ done: 0, total: selectedLinkedGitHubTickets.length });

    let updatedCount = 0;
    let unchangedCount = 0;
    let scopeWarnCount = 0;
    let failedCount = 0;
    let firstError = '';
    let stoppedUnconfigured = false;

    try {
      for (let i = 0; i < selectedLinkedGitHubTickets.length; i += 1) {
        const ticket = selectedLinkedGitHubTickets[i];
        const project = projects.find((p) => p.id === ticket.projectId);
        try {
          const result = await pluginRegistry.pullFromProvider('github-sync', ticket, token, cfg, project);
          if (!result.configured && !result.error) {
            stoppedUnconfigured = true;
            onNotify(
              result.message || 'GITHUB_TOKEN is not configured yet. Add it in Settings -> Secrets.',
              'error',
            );
            break;
          }
          if (result.error) {
            failedCount += 1;
            if (!firstError) firstError = `${ticket.ticketKey}: ${result.error}`;
          } else if (result.synced && result.mappedStatus) {
            if (result.projectScopeWarning) scopeWarnCount += 1;
            if (result.mappedStatus !== ticket.status) {
              await updateTicketOperator(ticket.id, { status: result.mappedStatus });
              updatedCount += 1;
            } else {
              unchangedCount += 1;
            }
          }
        } catch (err) {
          failedCount += 1;
          if (!firstError) {
            firstError = `${ticket.ticketKey}: ${err instanceof Error ? err.message : 'Pull failed.'}`;
          }
        }
        setSyncProgress({ done: i + 1, total: selectedLinkedGitHubTickets.length });
      }

      if (!stoppedUnconfigured) {
        if (failedCount > 0) {
          onNotify(
            `Updated ${updatedCount}, unchanged ${unchangedCount}, failed ${failedCount}. ${firstError}`,
            'error',
          );
        } else if (updatedCount > 0) {
          onNotify(
            `Pulled status updates for ${updatedCount} of ${selectedLinkedGitHubTickets.length} GitHub-linked tickets.`,
          );
          setSelectedIds([]);
        } else if (scopeWarnCount > 0) {
          onNotify(
            'Checked linked GitHub issues, but GITHUB_TOKEN lacks read:project permission to read GitHub Project columns (like In Progress).',
            'error',
          );
        } else {
          onNotify(`All ${unchangedCount} linked GitHub ${unchangedCount === 1 ? 'ticket is' : 'tickets are'} already up to date.`);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk GitHub pull failed.', 'error');
    } finally {
      setSyncingProvider(null);
      setSyncProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              id="board-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search key, summary, label... (/)"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={selectedProjectId}
            onChange={(e) => onChangeProjectFilter(e.target.value)}
            aria-label="Filter by project"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="all">All projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} — {p.name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)}
            aria-label="Filter by priority"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'duplicates' | 'all' | 'rejected')}
            aria-label="Filter by status"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="active">Active</option>
            {isAdmin && (
              <option value="duplicates">Possible duplicates ({duplicateMap.size})</option>
            )}
            <option value="all">All statuses</option>
            <option value="rejected">Rejected only</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setLayout('board')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                layout === 'board' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setLayout('table')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                layout === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Table
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New request</span>
          </button>
        </div>
      </div>

      {/* Operator selection & bulk Git sync bar */}
      {isAdmin && ((layout === 'board' && filtered.length > 0) || selection.selectedCount > 0) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-xl border transition-colors ${
            selection.selectedCount > 0
              ? 'bg-blue-50/80 border-blue-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {layout === 'board' ? (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={selection.allSelected}
                  onChange={handleToggleAllVisible}
                  disabled={filtered.length === 0 || Boolean(syncingProvider)}
                  aria-label="Select all visible tickets"
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer disabled:opacity-50"
                />
                <span>
                  {selection.selectedCount > 0
                    ? `${selection.selectedCount} of ${selection.visibleCount} selected`
                    : `Select all (${selection.visibleCount})`}
                </span>
              </label>
            ) : (
              <span className="text-xs font-medium text-slate-700">
                {selection.selectedCount} of {selection.visibleCount} selected
              </span>
            )}
            {syncProgress && syncingProvider && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-800 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {syncingProvider === 'github-pull'
                    ? `Pulling ${syncProgress.done} / ${syncProgress.total} from GitHub...`
                    : `Syncing ${syncProgress.done} / ${syncProgress.total} to ${syncingProvider === 'github-sync' ? 'GitHub' : 'GitLab'}...`}
                </span>
              </span>
            )}
          </div>

          {selection.selectedCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {gitSync.github && (
                <button
                  type="button"
                  onClick={() => void handleBulkSync('github-sync')}
                  disabled={Boolean(syncingProvider)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingProvider === 'github-sync' ? 'animate-spin' : ''}`} />
                  <span>Sync to GitHub</span>
                </button>
              )}
              {gitSync.github && selectedLinkedGitHubTickets.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleBulkPullGitHub()}
                  disabled={Boolean(syncingProvider)}
                  className="px-3 py-1.5 text-xs font-medium bg-white text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingProvider === 'github-pull' ? 'animate-spin' : ''}`} />
                  <span>Pull from GitHub ({selectedLinkedGitHubTickets.length})</span>
                </button>
              )}
              {gitSync.gitlab && (
                <button
                  type="button"
                  onClick={() => void handleBulkSync('gitlab-sync')}
                  disabled={Boolean(syncingProvider)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    gitSync.github
                      ? 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingProvider === 'gitlab-sync' ? 'animate-spin' : ''}`} />
                  <span>Sync to GitLab</span>
                </button>
              )}
              {!gitSync.anyEnabled && (
                <span className="text-xs text-slate-500">
                  Enable GitHub or GitLab Sync in Plugins to bulk sync.
                </span>
              )}
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={Boolean(syncingProvider)}
                aria-label="Clear selection"
                className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>
      )}

      {layout === 'board' ? (
        <div className="grid lg:grid-cols-3 gap-4 items-start">
          {COLUMNS.map((col) => {
            const colTickets = filtered.filter((t) => t.queue === col.key);
            return (
              <div key={col.key} className="bg-slate-100/80 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="px-1 flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{col.label}</h3>
                    <p className="text-xs text-slate-500">{col.description}</p>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{colTickets.length}</span>
                </div>

                {colTickets.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg bg-white/60">
                    Nothing in {col.label.toLowerCase()}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {colTickets.map((t) => {
                      const org = orgs.find((o) => o.id === t.orgId);
                      const isSelected = selectedIdSet.has(t.id);
                      const dupInfo = isAdmin ? duplicateMap.get(t.id) : undefined;
                      const nextQueue: TicketQueue | null =
                        t.queue === 'intake' ? 'fix-queue' : t.queue === 'fix-queue' ? 'backlog' : null;
                      return (
                        <div
                          key={t.id}
                          onClick={() => onSelectTicket(t)}
                          className={`bg-white border rounded-lg p-3.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-blue-500 ring-1 ring-blue-100'
                              : dupInfo
                                ? 'border-amber-300 hover:border-amber-400'
                                : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex items-center gap-2 min-w-0">
                              {isAdmin && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  disabled={Boolean(syncingProvider)}
                                  aria-label={`Select ${t.ticketKey}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    lastShiftRef.current = e.shiftKey;
                                  }}
                                  onChange={() => handleToggleOne(t.id, lastShiftRef.current)}
                                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0 disabled:opacity-50"
                                />
                              )}
                              <span className="font-mono font-medium text-slate-700 truncate">{t.ticketKey}</span>
                            </div>
                            <PriorityText priority={t.priority} />
                          </div>
                          <p className="mt-1.5 text-sm font-medium text-slate-900 leading-snug line-clamp-2">
                            {t.title}
                          </p>
                          {dupInfo && (
                            <p
                              title={`Shared terms: ${dupInfo.sharedTerms.join(', ') || 'title match'}`}
                              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-800"
                            >
                              <Copy className="w-3 h-3 shrink-0" />
                              <span>
                                Possible dup · {dupInfo.topMatchKey}
                                {!dupInfo.topSameOrg ? ' (cross-org)' : ''}
                              </span>
                            </p>
                          )}
                          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="truncate">{org?.name || t.orgId}</span>
                              <span aria-hidden="true">·</span>
                              <StatusText status={t.status} />
                            </div>
                            {t.gitSyncState === 'synced' && t.gitIssueNumber > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 shrink-0">
                                <GitPullRequest className="w-3 h-3" />
                                #{t.gitIssueNumber}
                              </span>
                            )}
                          </div>
                          {isAdmin && nextQueue && (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex justify-end">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void moveQueue(t, nextQueue);
                                }}
                                className="text-xs font-medium text-slate-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
                              >
                                <span>Move to {nextQueue === 'fix-queue' ? 'Fix Queue' : 'Backlog'}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                {isAdmin && (
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      ref={layout === 'table' ? selectAllRef : undefined}
                      type="checkbox"
                      checked={selection.allSelected}
                      onChange={handleToggleAllVisible}
                      disabled={filtered.length === 0 || Boolean(syncingProvider)}
                      aria-label="Select all visible tickets"
                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer align-middle disabled:opacity-50"
                    />
                  </th>
                )}
                <th className="py-2.5 px-4">Key</th>
                <th className="py-2.5 px-4">Summary</th>
                <th className="py-2.5 px-4">Org</th>
                <th className="py-2.5 px-4">Queue</th>
                <th className="py-2.5 px-4">Priority</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Git</th>
                <th className="py-2.5 px-4 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="py-10 px-4 text-center text-xs text-slate-500">
                    No matching support requests.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const org = orgs.find((o) => o.id === t.orgId);
                  const isSelected = selectedIdSet.has(t.id);
                  const dupInfo = isAdmin ? duplicateMap.get(t.id) : undefined;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onSelectTicket(t)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/50 hover:bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      {isAdmin && (
                        <td
                          className="py-2.5 pl-4 pr-2 w-10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={Boolean(syncingProvider)}
                            aria-label={`Select ${t.ticketKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              lastShiftRef.current = e.shiftKey;
                            }}
                            onChange={() => handleToggleOne(t.id, lastShiftRef.current)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer align-middle disabled:opacity-50"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        <span>{t.ticketKey}</span>
                        {dupInfo && (
                          <span
                            title={`Possible duplicate of ${dupInfo.topMatchKey}${!dupInfo.topSameOrg ? ' (cross-org)' : ''}`}
                            className="ml-2 font-sans font-medium text-amber-800"
                          >
                            Dup?
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 max-w-md truncate">{t.title}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">{org?.name || t.orgId}</td>
                      <td className="py-2.5 px-4">
                        {isClosedOrRejected(t.status) ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <QueueText queue={t.queue} />
                        )}
                      </td>
                      <td className="py-2.5 px-4"><PriorityText priority={t.priority} /></td>
                      <td className="py-2.5 px-4"><StatusText status={t.status} /></td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {t.gitSyncState === 'synced' && t.gitIssueNumber > 0 ? `#${t.gitIssueNumber}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(t.updatedAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

