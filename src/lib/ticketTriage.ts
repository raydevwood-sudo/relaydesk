import type { Ticket, TicketCategory, TicketStatus } from './types';

export interface TriageCandidate {
  id: string;
  ticketKey: string;
  title: string;
  category: TicketCategory;
  status: TicketStatus;
  projectId: string;
  orgId: string;
}

export interface SimilarTicketMatch {
  id: string;
  ticketKey: string;
  title: string;
  status: TicketStatus;
  reason: string;
  confidence: 'high' | 'medium';
}

export interface TicketCheckResult {
  similarTickets: SimilarTicketMatch[];
  multipleIssuesDetected: boolean;
  distinctIssues: string[];
  suggestion: string;
}

export interface RejectionPreset {
  id: string;
  label: string;
  defaultReason: string;
  isDuplicate?: boolean;
}

export const REJECTION_PRESETS: RejectionPreset[] = [
  {
    id: 'duplicate',
    label: 'Duplicate of existing ticket',
    defaultReason: 'Duplicate of an existing request. Please follow the linked ticket for updates.',
    isDuplicate: true,
  },
  {
    id: 'multi-issue',
    label: 'Multiple unrelated issues',
    defaultReason: 'This request combines unrelated issues. Please resubmit each issue as its own focused ticket so we can track and resolve them separately.',
  },
  {
    id: 'needs-detail',
    label: 'Missing reproducible details',
    defaultReason: 'Not enough information to investigate. Please resubmit with steps to reproduce, affected account or URL, and expected behavior.',
  },
  {
    id: 'out-of-scope',
    label: 'Out of scope / won’t fix',
    defaultReason: 'This request falls outside the current support scope or roadmap.',
  },
  {
    id: 'custom',
    label: 'Other reason',
    defaultReason: '',
  },
];

export function isClosedOrRejected(status: TicketStatus): boolean {
  return status === 'closed' || status === 'rejected';
}

export function isActiveTicket(status: TicketStatus): boolean {
  return status !== 'closed' && status !== 'resolved' && status !== 'rejected';
}

export function isAiTriageEnabled(
  pluginConfigs: Record<string, { enabled?: boolean } | undefined>,
  isAdmin: boolean,
): boolean {
  if (!isAdmin) return false;
  return Boolean(pluginConfigs['ai-triage']?.enabled);
}

export function buildTriageCandidates(
  tickets: Ticket[],
  options: { orgId?: string; projectId?: string; excludeTicketId?: string; limit?: number },
): TriageCandidate[] {
  const max = Math.min(Math.max(options.limit ?? 35, 1), 40);
  return tickets
    .filter((t) => {
      if (options.excludeTicketId && t.id === options.excludeTicketId) return false;
      if (options.orgId && t.orgId !== options.orgId) return false;
      if (options.projectId && t.projectId !== options.projectId) return false;
      return true;
    })
    .slice(0, max)
    .map((t) => ({
      id: t.id,
      ticketKey: t.ticketKey,
      title: t.title.slice(0, 140),
      category: t.category,
      status: t.status,
      projectId: t.projectId,
      orgId: t.orgId,
    }));
}

export function sanitizeTicketCheckResult(
  raw: unknown,
  candidates: Array<Pick<TriageCandidate, 'id' | 'ticketKey' | 'title' | 'status'>>,
): TicketCheckResult {
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const rawMatches = Array.isArray(obj.similarTickets) ? obj.similarTickets : [];
  const seenIds = new Set<string>();
  const similarTickets: SimilarTicketMatch[] = [];

  for (const item of rawMatches) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const candidate = candidateById.get(id);
    if (!candidate || seenIds.has(id)) continue;
    seenIds.add(id);
    const confidence = entry.confidence === 'high' ? 'high' : 'medium';
    const reason =
      typeof entry.reason === 'string' && entry.reason.trim()
        ? entry.reason.trim().slice(0, 180)
        : 'Similar topic or symptom.';
    similarTickets.push({
      id: candidate.id,
      ticketKey: candidate.ticketKey,
      title: candidate.title,
      status: candidate.status,
      reason,
      confidence,
    });
    if (similarTickets.length >= 5) break;
  }

  const rawIssues = Array.isArray(obj.distinctIssues) ? obj.distinctIssues : [];
  const distinctIssues = rawIssues
    .filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
    .map((i) => i.trim().slice(0, 140))
    .slice(0, 5);

  const multipleIssuesDetected = Boolean(obj.multipleIssuesDetected) && distinctIssues.length >= 2;
  const suggestion =
    typeof obj.suggestion === 'string' ? obj.suggestion.trim().slice(0, 280) : '';

  return {
    similarTickets,
    multipleIssuesDetected,
    distinctIssues: multipleIssuesDetected ? distinctIssues : [],
    suggestion,
  };
}
