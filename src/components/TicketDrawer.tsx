import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  ExternalLink,
  GitPullRequest,
  Lock,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getBackend } from '../lib/backend';
import {
  addTicketComment,
  deleteTicket,
  getReporterEmailForAdmin,
  updateTicketOperator,
  updateTicketTier1,
} from '../lib/dataService';
import { runTicketTriageCheck } from '../lib/aiTriageClient';
import {
  buildDuplicateRejectionReason,
  findDuplicateCandidates,
} from '../lib/duplicateDetection';
import { getEnabledGitSyncProviders } from '../lib/gitSyncPlugins';
import {
  getAdjacentTicketId,
  isSubmitChord,
  isTypingTarget,
  resolveTicketDrawerEscape,
  shouldHandleEscape,
} from '../lib/keyboard';
import {
  isAiTriageEnabled,
  isClosedOrRejected,
  REJECTION_PRESETS,
  type TicketCheckResult,
} from '../lib/ticketTriage';
import {
  CATEGORY_LABELS,
  type ClientOrg,
  type PluginConfig,
  type Project,
  type Ticket,
  type TicketComment,
  type TicketPriority,
  type TicketQueue,
  type TicketStatus,
} from '../lib/types';
import { pluginRegistry } from '../plugins';
import { FIELD_LIMITS, safeExternalUrl } from '../lib/validation';
import { formatRelativeTime, PriorityText, StatusText } from './StatusText';
import { TicketAttachments } from './TicketAttachments';

interface TicketDrawerProps {
  ticket: Ticket | null;
  allTickets: Ticket[];
  orderedTicketIds?: string[];
  orgs?: ClientOrg[];
  project?: Project;
  org?: ClientOrg;
  isAdmin: boolean;
  userUid: string;
  userName: string;
  pluginConfigs: Record<string, PluginConfig>;
  onSelectTicketById: (ticketId: string) => void;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function TicketDrawer({
  ticket,
  allTickets,
  orderedTicketIds,
  orgs = [],
  project,
  org,
  isAdmin,
  userUid,
  userName,
  pluginConfigs,
  onSelectTicketById,
  onClose,
  onNotify,
}: TicketDrawerProps) {
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'internal'>('public');
  const [posting, setPosting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectPresetId, setRejectPresetId] = useState('duplicate');
  const [rejectReason, setRejectReason] = useState(REJECTION_PRESETS[0].defaultReason);
  const [selectedDuplicateId, setSelectedDuplicateId] = useState('');
  const [duplicateSearch, setDuplicateSearch] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  const [similarResult, setSimilarResult] = useState<TicketCheckResult | null>(null);
  const [similarError, setSimilarError] = useState('');

  const ticketId = ticket?.id;
  const ticketOrgId = ticket?.orgId;

  const orgNameById = useMemo(
    () => new Map(orgs.map((o) => [o.id, o.name])),
    [orgs],
  );

  const duplicateCandidates = useMemo(
    () => (ticket && isAdmin ? findDuplicateCandidates(ticket, allTickets) : []),
    [ticket, allTickets, isAdmin],
  );

  const selectedDuplicate = useMemo(
    () => duplicateCandidates.find((c) => c.ticket.id === selectedDuplicateId) || null,
    [duplicateCandidates, selectedDuplicateId],
  );

  const visibleDuplicateCandidates = useMemo(() => {
    const q = duplicateSearch.trim().toLowerCase();
    if (!q) return duplicateCandidates;
    return duplicateCandidates.filter((c) => {
      const candidateOrg = orgNameById.get(c.ticket.orgId) || c.ticket.orgId;
      return `${c.ticket.ticketKey} ${c.ticket.title} ${candidateOrg} ${c.ticket.status}`
        .toLowerCase()
        .includes(q);
    });
  }, [duplicateCandidates, duplicateSearch, orgNameById]);

  useEffect(() => {
    setRejectOpen(false);
    setConfirmDeleteOpen(false);
    setSimilarResult(null);
    setSimilarError('');
    setRejectPresetId('duplicate');
    setRejectReason(REJECTION_PRESETS[0].defaultReason);
    setSelectedDuplicateId('');
    setDuplicateSearch('');
  }, [ticketId]);

  useEffect(() => {
    if (!ticketId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldHandleEscape(e)) {
        e.preventDefault();
        const action = resolveTicketDrawerEscape({ confirmDeleteOpen, rejectOpen });
        if (action === 'close-delete') setConfirmDeleteOpen(false);
        else if (action === 'close-reject') setRejectOpen(false);
        else onClose();
        return;
      }
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (confirmDeleteOpen || rejectOpen) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;

      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        const list =
          orderedTicketIds && orderedTicketIds.length > 0
            ? orderedTicketIds
            : allTickets.map((t) => t.id);
        const nextId = getAdjacentTicketId(list, ticketId, key === 'j' ? 'next' : 'prev');
        if (nextId) {
          e.preventDefault();
          onSelectTicketById(nextId);
        }
      } else if (key === 'r' && isAdmin && ticket?.status !== 'rejected') {
        e.preventDefault();
        setRejectOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    ticketId,
    ticket?.status,
    confirmDeleteOpen,
    rejectOpen,
    onClose,
    orderedTicketIds,
    allTickets,
    onSelectTicketById,
    isAdmin,
  ]);

  useEffect(() => {
    if (!ticketId || !ticketOrgId) {
      setComments([]);
      return;
    }
    return getBackend().subscribeComments(
      { ticketId, orgId: ticketOrgId, isAdmin },
      (list) => setComments(list),
    );
  }, [ticketId, ticketOrgId, isAdmin]);

  if (!ticket) return null;

  const gitIssueHref = safeExternalUrl(ticket.gitIssueUrl);

  const handleOperatorUpdate = async (
    updates: Partial<Pick<Ticket, 'queue' | 'status' | 'priority'>>,
  ) => {
    setSaving(true);
    try {
      await updateTicketOperator(ticket.id, updates);
      onNotify(`Updated ${ticket.ticketKey}.`);
      if (updates.status) {
        const token = await getBackend().getAuthToken();
        if (token) {
          void pluginRegistry.emitEvent(
            'ticket.status_changed',
            { ...ticket, ...updates },
            pluginConfigs,
            token,
          );
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTier1Priority = async (priority: TicketPriority) => {
    setSaving(true);
    try {
      await updateTicketTier1(ticket.id, { priority });
      onNotify(`Priority updated to ${priority}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update priority.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePushToGit = async (providerId: 'github-sync' | 'gitlab-sync') => {
    const token = await getBackend().getAuthToken();
    if (!token) return;
    const cfg = pluginConfigs[providerId];
    if (!cfg) {
      onNotify('Configure this Git plugin in Plugins first.', 'error');
      return;
    }
    setPushing(true);
    try {
      const reporterEmail = await getReporterEmailForAdmin(ticket.reporterUid);
      const result = await pluginRegistry.pushToProvider(providerId, ticket, token, cfg, project, {
        orgName: org?.name || ticket.orgId,
        orgSlug: org?.slug || ticket.orgId,
        reporterEmail,
      });
      if (result.error) {
        onNotify(result.error, 'error');
        return;
      }
      if (!result.configured) {
        onNotify(result.message || 'Server token not configured yet. Add it in Settings -> Secrets.');
        return;
      }
      if (result.synced && result.issueNumber && result.issueUrl) {
        await updateTicketOperator(ticket.id, {
          gitProvider: result.provider || (providerId === 'github-sync' ? 'github' : 'gitlab'),
          gitIssueNumber: result.issueNumber,
          gitIssueUrl: result.issueUrl,
          gitSyncState: 'synced',
        });
        onNotify(`Synced ${ticket.ticketKey} with issue #${result.issueNumber}.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Git sync failed.', 'error');
    } finally {
      setPushing(false);
    }
  };

  const handlePullFromGitHub = async () => {
    const token = await getBackend().getAuthToken();
    if (!token) return;
    const cfg = pluginConfigs['github-sync'];
    if (!cfg || !cfg.enabled) {
      onNotify('Enable the GitHub Issues Sync plugin in Plugins first.', 'error');
      return;
    }
    setPulling(true);
    try {
      const result = await pluginRegistry.pullFromProvider('github-sync', ticket, token, cfg, project);
      if (result.error) {
        onNotify(result.error, 'error');
        return;
      }
      if (!result.configured) {
        onNotify(result.message || 'GITHUB_TOKEN is not configured yet. Add it in Settings -> Secrets.');
        return;
      }
      if (result.synced && result.mappedStatus) {
        const readable = result.mappedStatus.replace('_', ' ');
        const sourceHint =
          result.statusSource === 'project_status' && result.matchedValue
            ? ` (GitHub Project: ${result.matchedValue})`
            : result.statusSource === 'label' && result.matchedValue
              ? ` (label: ${result.matchedValue})`
              : result.statusSource === 'github_state'
                ? ' (GitHub issue closed)'
                : '';

        if (result.mappedStatus !== ticket.status) {
          await updateTicketOperator(ticket.id, { status: result.mappedStatus });
          void pluginRegistry.emitEvent(
            'ticket.status_changed',
            { ...ticket, status: result.mappedStatus },
            pluginConfigs,
            token,
          );
          onNotify(`Updated ${ticket.ticketKey} to ${readable}${sourceHint}.`);
        } else if (result.projectScopeWarning) {
          onNotify(
            `GitHub #${ticket.gitIssueNumber} is ${result.githubState || 'open'}, but GITHUB_TOKEN lacks read:project permission to read GitHub Project columns (like In Progress). Grant read:project or add an in-progress label.`,
            'error',
          );
        } else {
          onNotify(`${ticket.ticketKey} is already up to date (${readable}${sourceHint}).`);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'GitHub status pull failed.', 'error');
    } finally {
      setPulling(false);
    }
  };

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPosting(true);
    try {
      await addTicketComment({
        ticket,
        authorUid: userUid,
        authorName: userName,
        authorRole: isAdmin ? 'admin' : 'tier1',
        body: commentBody.trim(),
        source: 'portal',
        visibility: isAdmin ? visibility : 'public',
      });
      setCommentBody('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not post comment.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteTicket(ticket.id);
      onNotify(`Deleted ${ticket.ticketKey}.`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete ticket.', 'error');
    }
  };

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault();
    const cleanReason = rejectReason.trim();
    if (cleanReason.length < 3) {
      onNotify('Provide a brief reason so the submitter understands why this was rejected.', 'error');
      return;
    }
    setSaving(true);
    try {
      // Only store duplicateOfKey for same-org duplicates so cross-org ticket keys are never exposed.
      const cleanDupKey =
        rejectPresetId === 'duplicate' && selectedDuplicate?.sameOrg
          ? selectedDuplicate.ticket.ticketKey.trim().toUpperCase()
          : '';
      await updateTicketOperator(ticket.id, {
        status: 'rejected',
        rejectionReason: cleanReason,
        ...(cleanDupKey ? { duplicateOfKey: cleanDupKey } : {}),
      });
      setRejectOpen(false);
      onNotify(`Rejected ${ticket.ticketKey} with reason.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to reject ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFindSimilar = async () => {
    setSimilarError('');
    setSimilarResult(null);
    setCheckingSimilar(true);
    try {
      const result = await runTicketTriageCheck({
        title: ticket.title,
        description: ticket.description,
        category: ticket.category,
        existingTickets: allTickets,
        orgId: ticket.orgId,
        projectId: ticket.projectId,
        excludeTicketId: ticket.id,
      });
      setSimilarResult(result);
    } catch (err) {
      setSimilarError(err instanceof Error ? err.message : 'Unable to analyze ticket right now.');
    } finally {
      setCheckingSimilar(false);
    }
  };

  const openRejectAsDuplicate = (targetIdOrKey: string, matchReason?: string) => {
    const matched = allTickets.find(
      (t) =>
        t.id === targetIdOrKey ||
        t.ticketKey.toUpperCase() === targetIdOrKey.toUpperCase(),
    );
    setRejectPresetId('duplicate');
    setDuplicateSearch('');
    if (matched) {
      const sameOrg = matched.orgId === ticket.orgId;
      setSelectedDuplicateId(matched.id);
      setRejectReason(
        buildDuplicateRejectionReason(matched, sameOrg, { matchReason }),
      );
    } else {
      setSelectedDuplicateId('');
      setRejectReason(REJECTION_PRESETS[0].defaultReason);
    }
    setRejectOpen(true);
  };

  const duplicateTarget = ticket.duplicateOfKey
    ? allTickets.find(
        (t) =>
          t.ticketKey.toUpperCase() === ticket.duplicateOfKey?.toUpperCase() &&
          (isAdmin || t.orgId === ticket.orgId),
      )
    : undefined;
  const ticketLockedForTier1 = isClosedOrRejected(ticket.status);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
      <div className="w-full max-w-xl bg-white border-l border-slate-200 h-full flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span className="font-mono font-medium text-slate-900">{ticket.ticketKey}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{org?.name || ticket.orgId}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{project?.name || ticket.projectId}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && ticket.status !== 'rejected' && (
              <button
                type="button"
                onClick={() => setRejectOpen((v) => !v)}
                className="px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md flex items-center gap-1 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Reject</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen((v) => !v)}
                aria-label="Delete ticket permanently"
                title="Delete permanently"
                className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {ticket.status === 'rejected' && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-4 py-3 text-xs text-rose-900 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>Request rejected</span>
              </p>
              <p className="text-rose-800 leading-relaxed">
                {ticket.rejectionReason || 'No reason provided.'}
              </p>
              {ticket.duplicateOfKey && (
                <p className="pt-0.5 text-rose-800">
                  Linked ticket:{' '}
                  {duplicateTarget ? (
                    <button
                      type="button"
                      onClick={() => onSelectTicketById(duplicateTarget.id)}
                      className="font-mono font-semibold underline hover:text-rose-950 cursor-pointer"
                    >
                      {duplicateTarget.ticketKey} — {duplicateTarget.title}
                    </button>
                  ) : (
                    <span className="font-mono font-semibold">{ticket.duplicateOfKey}</span>
                  )}
                </p>
              )}
            </div>
          )}

          {isAdmin && confirmDeleteOpen && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-xs text-red-900">
                Permanently deleting removes this ticket for the submitter with no reason. Reject instead for normal triage.
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          )}

          {isAdmin && rejectOpen && (
            <form
              onSubmit={handleConfirmReject}
              className="bg-rose-50/70 border border-rose-200 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-rose-900">Reject ticket with reason</h3>
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="text-xs text-rose-700 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason preset</label>
                <select
                  value={rejectPresetId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRejectPresetId(id);
                    const preset = REJECTION_PRESETS.find((p) => p.id === id);
                    if (preset && preset.id !== 'custom') {
                      setRejectReason(preset.defaultReason);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-600"
                >
                  {REJECTION_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              {rejectPresetId === 'duplicate' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Choose existing ticket (optional)
                    </label>
                    {selectedDuplicate && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDuplicateId('');
                          setRejectReason(REJECTION_PRESETS[0].defaultReason);
                        }}
                        className="text-xs text-rose-700 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {selectedDuplicate && (
                    <div className="space-y-1.5">
                      <div className="bg-white border border-rose-300 rounded-lg px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900">
                            {selectedDuplicate.ticket.ticketKey}
                          </span>
                          <span
                            className={
                              selectedDuplicate.sameOrg
                                ? 'text-slate-600'
                                : 'text-amber-800 font-medium'
                            }
                          >
                            {orgNameById.get(selectedDuplicate.ticket.orgId) || selectedDuplicate.ticket.orgId}
                            {' · '}
                            {selectedDuplicate.sameOrg ? 'Same org' : 'Cross-org'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-800 font-medium truncate">
                          {selectedDuplicate.ticket.title}
                        </p>
                      </div>
                      {!selectedDuplicate.sameOrg && (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                          Cross-org duplicate: the other org&apos;s ticket key will not be saved or shown to the submitter. Consider keeping both open and linking them to the same Git issue instead.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={duplicateSearch}
                      onChange={(e) => setDuplicateSearch(e.target.value)}
                      placeholder="Search same-project tickets by key, title, or org..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-600"
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {duplicateCandidates.length === 0 ? (
                      <p className="px-3 py-3 text-xs text-slate-500">
                        No other non-rejected tickets in this project yet.
                      </p>
                    ) : visibleDuplicateCandidates.length === 0 ? (
                      <p className="px-3 py-3 text-xs text-slate-500">
                        No tickets match &ldquo;{duplicateSearch}&rdquo;.
                      </p>
                    ) : (
                      visibleDuplicateCandidates.map((candidate) => {
                        const isPicked = candidate.ticket.id === selectedDuplicateId;
                        const candidateOrg =
                          orgNameById.get(candidate.ticket.orgId) || candidate.ticket.orgId;
                        return (
                          <button
                            key={candidate.ticket.id}
                            type="button"
                            onClick={() => {
                              setSelectedDuplicateId(candidate.ticket.id);
                              setRejectReason(
                                buildDuplicateRejectionReason(
                                  candidate.ticket,
                                  candidate.sameOrg,
                                ),
                              );
                            }}
                            className={`w-full text-left px-3 py-2 transition-colors cursor-pointer ${
                              isPicked ? 'bg-rose-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {isPicked && <Check className="w-3 h-3 text-rose-700 shrink-0" />}
                                <span className="font-mono font-medium text-slate-800">
                                  {candidate.ticket.ticketKey}
                                </span>
                                {candidate.isLikely && (
                                  <span className="font-medium text-amber-800 whitespace-nowrap">
                                    Likely match
                                  </span>
                                )}
                              </span>
                              <span
                                className={`truncate ${
                                  candidate.sameOrg ? 'text-slate-500' : 'text-amber-800 font-medium'
                                }`}
                              >
                                {candidate.sameOrg ? 'Same org' : 'Cross-org'}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-medium text-slate-900 truncate">
                              {candidate.ticket.title}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 truncate">
                              {candidateOrg} · <span className="capitalize">{candidate.ticket.status.replace('_', ' ')}</span>
                              {candidate.sharedTerms.length > 0
                                ? ` · Shared: ${candidate.sharedTerms.slice(0, 3).join(', ')}`
                                : ''}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Message shown to submitter
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  onKeyDown={(e) => {
                    if (isSubmitChord(e) && !saving && rejectReason.trim().length >= 3) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  maxLength={FIELD_LIMITS.rejectionReason}
                  rows={3}
                  required
                  placeholder="Explain why this ticket is being rejected or what to submit instead."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-600 resize-y"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || rejectReason.trim().length < 3}
                  className="px-3.5 py-1.5 text-xs font-medium bg-rose-700 text-white rounded-lg hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Rejecting...' : 'Confirm rejection'}
                </button>
              </div>
            </form>
          )}

          <div>
            <h2 className="text-xl font-semibold text-slate-900 leading-snug">{ticket.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{CATEGORY_LABELS[ticket.category]}</span>
              <span aria-hidden="true">·</span>
              <PriorityText priority={ticket.priority} />
              <span aria-hidden="true">·</span>
              <StatusText status={ticket.status} />
              <span aria-hidden="true">·</span>
              <span>Reported by {ticket.reporterName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatRelativeTime(ticket.createdAt)}</span>
            </div>
            <p className="mt-4 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
              {ticket.description || 'No description provided.'}
            </p>
            {ticket.labels.length > 0 && (
              <div className="mt-3 text-xs text-slate-500">
                Labels: {ticket.labels.join(' · ')}
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-slate-200 grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
              {isAdmin ? (
                <select
                  value={ticket.status}
                  disabled={saving}
                  onChange={(e) => {
                    const next = e.target.value as TicketStatus;
                    if (next === 'rejected') {
                      setRejectOpen(true);
                    } else {
                      void handleOperatorUpdate({ status: next });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="open">Open</option>
                  <option value="triaged">Triaged</option>
                  <option value="in_progress">In Progress</option>
                  <option value="in_review">In Review</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                  <option value="rejected">Rejected</option>
                </select>
              ) : (
                <div className="py-1.5">
                  <StatusText status={ticket.status} />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Priority</label>
              {isAdmin || !ticketLockedForTier1 ? (
                <select
                  value={ticket.priority}
                  disabled={saving}
                  onChange={(e) =>
                    isAdmin
                      ? handleOperatorUpdate({ priority: e.target.value as TicketPriority })
                      : handleTier1Priority(e.target.value as TicketPriority)
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              ) : (
                <div className="py-1.5">
                  <PriorityText priority={ticket.priority} />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Queue</label>
              {isAdmin ? (
                <select
                  value={ticket.queue}
                  disabled={saving}
                  onChange={(e) => handleOperatorUpdate({ queue: e.target.value as TicketQueue })}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="intake">Intake</option>
                  <option value="fix-queue">Fix Queue</option>
                  <option value="backlog">Backlog</option>
                </select>
              ) : (
                <div className="py-1.5 text-xs text-slate-700 capitalize">{ticket.queue.replace('-', ' ')}</div>
              )}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Developer Git Sync</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {ticket.gitSyncState === 'synced' && ticket.gitIssueNumber > 0
                    ? `Synced with ${ticket.gitProvider} issue #${ticket.gitIssueNumber}`
                    : project?.gitRepo
                      ? `Target repo: ${project.gitRepo}`
                      : 'Not yet linked to a Git issue'}
                </p>
              </div>
              {gitIssueHref && (
                <a
                  href={gitIssueHref}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  <span>Open #{ticket.gitIssueNumber}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {isAdmin && (() => {
              const gitSync = getEnabledGitSyncProviders(pluginConfigs);
              if (!gitSync.anyEnabled) {
                return (
                  <p className="mt-2.5 text-xs text-slate-500">
                    No Git sync plugins enabled. Turn on GitHub or GitLab Sync in Plugins.
                  </p>
                );
              }
              return (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {gitSync.github && (
                    <button
                      type="button"
                      disabled={pushing || pulling}
                      onClick={() => handlePushToGit('github-sync')}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <GitPullRequest className="w-3.5 h-3.5" />
                      <span>{ticket.gitProvider === 'github' && ticket.gitIssueNumber > 0 ? 'Update GitHub Issue' : 'Push to GitHub'}</span>
                    </button>
                  )}
                  {gitSync.github && ticket.gitProvider === 'github' && ticket.gitIssueNumber > 0 && (
                    <button
                      type="button"
                      disabled={pushing || pulling}
                      onClick={() => void handlePullFromGitHub()}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${pulling ? 'animate-spin' : ''}`} />
                      <span>{pulling ? 'Pulling...' : 'Pull from GitHub'}</span>
                    </button>
                  )}
                  {gitSync.gitlab && (
                    <button
                      type="button"
                      disabled={pushing || pulling}
                      onClick={() => handlePushToGit('gitlab-sync')}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <GitPullRequest className="w-3.5 h-3.5" />
                      <span>{ticket.gitProvider === 'gitlab' && ticket.gitIssueNumber > 0 ? 'Update GitLab Issue' : 'Push to GitLab'}</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {isAdmin && (
            <div className="pt-5 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">Duplicate & scope triage</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isAiTriageEnabled(pluginConfigs, isAdmin)
                      ? 'Compare against tickets in this org and project before queuing.'
                      : 'AI check is turned off in Plugins. Local duplicate flags and the searchable rejection picker remain active.'}
                  </p>
                </div>
                {isAiTriageEnabled(pluginConfigs, isAdmin) && (
                  <button
                    type="button"
                    disabled={checkingSimilar}
                    onClick={() => void handleFindSimilar()}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                    <span>{checkingSimilar ? 'Checking...' : 'Find similar'}</span>
                  </button>
                )}
              </div>

              {isAiTriageEnabled(pluginConfigs, isAdmin) && similarError && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {similarError}
                </p>
              )}

              {isAiTriageEnabled(pluginConfigs, isAdmin) && similarResult && (
                <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 space-y-2.5">
                  {similarResult.suggestion && (
                    <p className="text-xs text-slate-700">{similarResult.suggestion}</p>
                  )}
                  {similarResult.similarTickets.length === 0 && !similarResult.multipleIssuesDetected && (
                    <p className="text-xs text-slate-600">
                      No likely duplicates or unrelated bundled issues detected.
                    </p>
                  )}
                  {similarResult.similarTickets.map((match) => (
                    <div
                      key={match.id}
                      className="bg-white border border-slate-200 rounded-md px-3 py-2 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          <span className="font-mono text-slate-600 mr-1.5">{match.ticketKey}</span>
                          {match.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{match.reason}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectTicketById(match.id)}
                          className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openRejectAsDuplicate(match.id, match.reason)}
                          className="text-xs font-medium text-rose-700 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Reject as dup
                        </button>
                      </div>
                    </div>
                  ))}
                  {similarResult.multipleIssuesDetected && (
                    <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-xs text-amber-900 space-y-1">
                      <p className="font-medium flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Multiple unrelated issues detected</span>
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
                        {similarResult.distinctIssues.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectPresetId('multi-issue');
                          setRejectReason(
                            `This ticket combines multiple unrelated issues (${similarResult.distinctIssues.join('; ')}). Please resubmit each as its own focused request.`,
                          );
                          setRejectOpen(true);
                        }}
                        className="mt-1 text-xs font-medium text-rose-700 hover:underline cursor-pointer"
                      >
                        Draft rejection asking to split
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <TicketAttachments
            ticket={ticket}
            userUid={userUid}
            userName={userName}
            isAdmin={isAdmin}
            lockedForTier1={ticketLockedForTier1}
            onNotify={onNotify}
          />

          <div className="pt-5 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-900">
              Updates & comments ({comments.length})
            </h3>
            <div className="mt-3 space-y-4">
              {comments.length === 0 ? (
                <p className="text-xs text-slate-500">No updates yet. Post a note below to share real-time progress.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-900">{c.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{c.authorRole === 'admin' ? 'Operator' : c.authorRole === 'git' ? c.source : 'Tier 1'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatRelativeTime(c.createdAt)}</span>
                      {c.visibility === 'internal' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Lock className="w-3 h-3" />
                            Internal note
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{c.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {(isAdmin || !ticketLockedForTier1) && (
          <form onSubmit={handlePostComment} className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
            <textarea
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              onKeyDown={(e) => {
                if (isSubmitChord(e) && !posting && commentBody.trim()) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={2}
              placeholder={isAdmin && visibility === 'internal' ? 'Add an internal operator note...' : 'Post a real-time status update...'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              {isAdmin ? (
                <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      visibility === 'public' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Client visible
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('internal')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      visibility === 'internal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Internal only
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-500">Visible to your org and operator</span>
              )}
              <button
                type="submit"
                disabled={posting || !commentBody.trim()}
                className="px-3.5 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{posting ? 'Posting...' : 'Post update'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
