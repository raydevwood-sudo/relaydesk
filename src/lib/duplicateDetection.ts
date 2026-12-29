import { isClosedOrRejected } from './ticketTriage';
import type { Ticket } from './types';

export const DUPLICATE_LIKELY_THRESHOLD = 0.36;
export const DUPLICATE_HIGH_THRESHOLD = 0.56;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'when',
  'not',
  'are',
  'was',
  'were',
  'have',
  'has',
  'had',
  'into',
  'onto',
  'about',
  'after',
  'before',
  'over',
  'under',
  'again',
  'also',
  'just',
  'very',
  'some',
  'more',
  'only',
  'than',
  'then',
  'they',
  'them',
  'their',
  'there',
  'what',
  'which',
  'while',
  'where',
  'who',
  'why',
  'how',
  'you',
  'your',
  'our',
  'all',
  'any',
  'but',
  'can',
  'cannot',
  'cant',
  'could',
  'would',
  'should',
  'does',
  'dont',
  'didnt',
  'wont',
  'isnt',
  'arent',
  'issue',
  'issues',
  'error',
  'errors',
  'bug',
  'bugs',
  'problem',
  'problems',
  'please',
  'unable',
  'getting',
  'shows',
  'showing',
  'happening',
  'broken',
  'working',
  'work',
  'fails',
  'failing',
  'failed',
  'help',
  'need',
  'needs',
  'request',
  'ticket',
  'page',
  'screen',
  'user',
  'users',
  'app',
  'system',
  'click',
  'clicking',
]);

export interface TicketSimilarity {
  score: number;
  sharedTerms: string[];
  sameOrg: boolean;
  isLikely: boolean;
  confidence: 'high' | 'medium' | 'low';
}

export interface DuplicateCandidate extends TicketSimilarity {
  ticket: Ticket;
}

export interface DuplicatePair {
  id: string;
  a: Ticket;
  b: Ticket;
  score: number;
  sharedTerms: string[];
  sameOrg: boolean;
  confidence: 'high' | 'medium';
}

export interface TicketDuplicateSummary {
  count: number;
  hasSameOrg: boolean;
  hasCrossOrg: boolean;
  topMatchId: string;
  topMatchKey: string;
  topScore: number;
  topSameOrg: boolean;
  sharedTerms: string[];
}

export function normalizeTicketTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenizeTicketText(value: string): Set<string> {
  const tokens = new Set<string>();
  const cleaned = value.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ');
  for (const part of cleaned.split(/\s+/)) {
    if (part.length < 3) continue;
    if (STOP_WORDS.has(part)) continue;
    tokens.add(part);
  }
  return tokens;
}

function intersectTerms(a: Set<string>, b: Set<string>): string[] {
  const shared: string[] = [];
  for (const term of a) {
    if (b.has(term)) shared.push(term);
  }
  return shared;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const term of a) {
    if (b.has(term)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function overlapCoeff(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const term of a) {
    if (b.has(term)) inter += 1;
  }
  const denom = Math.min(a.size, b.size);
  return denom === 0 ? 0 : inter / denom;
}

function toTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'object' && 'seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function computeTicketSimilarity(a: Ticket, b: Ticket): TicketSimilarity {
  const sameOrg = a.orgId === b.orgId;
  if (a.id === b.id || a.projectId !== b.projectId) {
    return {
      score: 0,
      sharedTerms: [],
      sameOrg,
      isLikely: false,
      confidence: 'low',
    };
  }

  const normTitleA = normalizeTicketTitle(a.title);
  const normTitleB = normalizeTicketTitle(b.title);
  const exactTitleMatch = normTitleA.length >= 6 && normTitleA === normTitleB;

  const titleA = tokenizeTicketText(`${a.title} ${(a.labels || []).join(' ')}`);
  const titleB = tokenizeTicketText(`${b.title} ${(b.labels || []).join(' ')}`);
  const descA = tokenizeTicketText(a.description || '');
  const descB = tokenizeTicketText(b.description || '');

  const allA = new Set<string>([...titleA, ...descA]);
  const allB = new Set<string>([...titleB, ...descB]);

  const sharedTitle = intersectTerms(titleA, titleB);
  const sharedDesc = intersectTerms(descA, descB).filter((t) => !titleA.has(t) || !titleB.has(t));
  const sharedTerms = [...sharedTitle, ...sharedDesc].slice(0, 5);

  if (exactTitleMatch) {
    return {
      score: 1,
      sharedTerms: sharedTerms.length > 0 ? sharedTerms : Array.from(titleA).slice(0, 5),
      sameOrg,
      isLikely: true,
      confidence: 'high',
    };
  }

  const titleJac = jaccard(titleA, titleB);
  const titleOvl = overlapCoeff(titleA, titleB);
  const rawTitleScore = 0.65 * titleJac + 0.35 * titleOvl;
  const titleScore = sharedTitle.length >= 2 ? rawTitleScore : rawTitleScore * 0.4;

  const descJac = jaccard(descA, descB);
  const combinedJac = jaccard(allA, allB);

  const hasDescriptions = descA.size > 0 && descB.size > 0;
  let score = hasDescriptions
    ? titleScore * 0.65 + descJac * 0.2 + combinedJac * 0.15
    : titleScore * 0.8 + combinedJac * 0.2;

  if (a.category === b.category && sharedTerms.length > 0) {
    score += 0.06;
  }

  score = Math.min(1, Math.round(score * 1000) / 1000);

  const meetsTermFloor = sharedTerms.length >= 2;
  const isLikely = meetsTermFloor && score >= DUPLICATE_LIKELY_THRESHOLD;
  const confidence: 'high' | 'medium' | 'low' = !isLikely
    ? 'low'
    : score >= DUPLICATE_HIGH_THRESHOLD
      ? 'high'
      : 'medium';

  return {
    score,
    sharedTerms,
    sameOrg,
    isLikely,
    confidence,
  };
}

export function findDuplicateCandidates(target: Ticket, allTickets: Ticket[]): DuplicateCandidate[] {
  const candidates: DuplicateCandidate[] = [];

  for (const ticket of allTickets) {
    if (ticket.id === target.id) continue;
    if (ticket.projectId !== target.projectId) continue;
    if (ticket.status === 'rejected') continue;
    const sim = computeTicketSimilarity(target, ticket);
    candidates.push({ ticket, ...sim });
  }

  candidates.sort((left, right) => {
    if (left.isLikely !== right.isLikely) return left.isLikely ? -1 : 1;
    if (right.score !== left.score) return right.score - left.score;
    const leftClosed = isClosedOrRejected(left.ticket.status);
    const rightClosed = isClosedOrRejected(right.ticket.status);
    if (leftClosed !== rightClosed) return leftClosed ? 1 : -1;
    return toTimestampMs(right.ticket.updatedAt) - toTimestampMs(left.ticket.updatedAt);
  });

  return candidates;
}

export function findDashboardDuplicatePairs(tickets: Ticket[]): DuplicatePair[] {
  const eligible = tickets.filter((t) => !isClosedOrRejected(t.status));
  const pairs: DuplicatePair[] = [];

  for (let i = 0; i < eligible.length; i += 1) {
    const a = eligible[i];
    for (let j = i + 1; j < eligible.length; j += 1) {
      const b = eligible[j];
      if (a.projectId !== b.projectId) continue;
      if (a.status === 'resolved' && b.status === 'resolved') continue;
      const sim = computeTicketSimilarity(a, b);
      if (!sim.isLikely) continue;
      pairs.push({
        id: `${a.id}__${b.id}`,
        a,
        b,
        score: sim.score,
        sharedTerms: sim.sharedTerms,
        sameOrg: sim.sameOrg,
        confidence: sim.confidence === 'high' ? 'high' : 'medium',
      });
    }
  }

  pairs.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (left.sameOrg !== right.sameOrg) return left.sameOrg ? -1 : 1;
    return left.a.ticketKey.localeCompare(right.a.ticketKey);
  });

  return pairs;
}

export function buildDuplicateMap(pairs: DuplicatePair[]): Map<string, TicketDuplicateSummary> {
  const map = new Map<string, TicketDuplicateSummary>();

  const record = (ticket: Ticket, other: Ticket, pair: DuplicatePair) => {
    const existing = map.get(ticket.id);
    if (!existing) {
      map.set(ticket.id, {
        count: 1,
        hasSameOrg: pair.sameOrg,
        hasCrossOrg: !pair.sameOrg,
        topMatchId: other.id,
        topMatchKey: other.ticketKey,
        topScore: pair.score,
        topSameOrg: pair.sameOrg,
        sharedTerms: pair.sharedTerms,
      });
      return;
    }

    existing.count += 1;
    if (pair.sameOrg) existing.hasSameOrg = true;
    else existing.hasCrossOrg = true;

    if (pair.score > existing.topScore) {
      existing.topMatchId = other.id;
      existing.topMatchKey = other.ticketKey;
      existing.topScore = pair.score;
      existing.topSameOrg = pair.sameOrg;
      existing.sharedTerms = pair.sharedTerms;
    }
  };

  for (const pair of pairs) {
    record(pair.a, pair.b, pair);
    record(pair.b, pair.a, pair);
  }

  return map;
}

export function buildDuplicateRejectionReason(
  target: Pick<Ticket, 'ticketKey' | 'title' | 'gitSyncState' | 'gitIssueNumber'>,
  isSameOrg: boolean,
  options?: { matchReason?: string },
): string {
  if (isSameOrg) {
    const cleanedReason = options?.matchReason?.trim();
    if (cleanedReason) {
      return `Duplicate of ${target.ticketKey}: ${cleanedReason}`;
    }
    return `Duplicate of ${target.ticketKey} (${target.title}). Please follow that ticket for updates.`;
  }

  const gitRef =
    target.gitSyncState === 'synced' && target.gitIssueNumber > 0
      ? ` (tracking ref #${target.gitIssueNumber})`
      : '';
  return `Known issue — our team is already tracking this across affected accounts${gitRef}. Please let us know if you see new symptoms.`;
}
