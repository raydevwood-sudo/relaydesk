import type { Ticket } from './types';

type TimestampLike =
  | { toMillis?: () => number; toDate?: () => Date; seconds?: number; nanoseconds?: number }
  | Date
  | string
  | number
  | null
  | undefined;

export function getTimestampMs(value: TimestampLike): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value.toMillis === 'function') {
    const ms = value.toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value.toDate === 'function') {
    const ms = value.toDate().getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value.seconds === 'number') {
    const nanos = typeof value.nanoseconds === 'number' ? value.nanoseconds : 0;
    return value.seconds * 1000 + Math.floor(nanos / 1_000_000);
  }
  return 0;
}

export function sortTicketsByUpdatedDesc(tickets: Ticket[]): Ticket[] {
  return [...tickets].sort((a, b) => {
    const aMs = getTimestampMs(a.updatedAt) || getTimestampMs(a.createdAt);
    const bMs = getTimestampMs(b.updatedAt) || getTimestampMs(b.createdAt);
    if (bMs !== aMs) return bMs - aMs;
    return b.id.localeCompare(a.id);
  });
}

/**
 * Merges an authoritative Firestore snapshot list with locally confirmed,
 * just-created tickets that have not yet appeared in the snapshot stream.
 * Snapshot documents always take precedence when IDs match.
 */
export function mergeAndSortTickets(
  snapshotTickets: Ticket[],
  pendingTickets: Iterable<Ticket>,
): Ticket[] {
  const byId = new Map<string, Ticket>();
  for (const ticket of pendingTickets) {
    byId.set(ticket.id, ticket);
  }
  for (const ticket of snapshotTickets) {
    byId.set(ticket.id, ticket);
  }
  return sortTicketsByUpdatedDesc(Array.from(byId.values()));
}

export function filterUnconfirmedPending(
  pendingTickets: Iterable<Ticket>,
  snapshotTickets: Ticket[],
): Ticket[] {
  const confirmedIds = new Set(snapshotTickets.map((t) => t.id));
  const remaining: Ticket[] = [];
  for (const ticket of pendingTickets) {
    if (!confirmedIds.has(ticket.id)) {
      remaining.push(ticket);
    }
  }
  return remaining;
}
