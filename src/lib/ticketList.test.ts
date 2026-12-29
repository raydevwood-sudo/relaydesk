import test from 'node:test';
import assert from 'node:assert/strict';
import type { Ticket } from './types';
import {
  filterUnconfirmedPending,
  getTimestampMs,
  mergeAndSortTickets,
  sortTicketsByUpdatedDesc,
} from './ticketList';

function makeTicket(overrides: Partial<Ticket> & { id: string }): Ticket {
  return {
    ticketKey: overrides.id.toUpperCase(),
    title: 'Sample issue',
    description: 'Details',
    orgId: 'acme',
    projectId: 'proj-1',
    reporterUid: 'u1',
    reporterName: 'Tech One',
    category: 'bug',
    priority: 'medium',
    queue: 'intake',
    status: 'open',
    gitProvider: 'none',
    gitIssueNumber: 0,
    gitIssueUrl: '',
    gitSyncState: 'not_synced',
    labels: ['bug'],
    commentCount: 0,
    ...overrides,
  };
}

function fakeTs(ms: number) {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
  } as unknown as Ticket['updatedAt'];
}

test('getTimestampMs handles Timestamp-like, Date, string, and missing values', () => {
  assert.equal(getTimestampMs(fakeTs(1_700_000_000_123)), 1_700_000_000_123);
  assert.equal(getTimestampMs(new Date(5000)), 5000);
  assert.equal(getTimestampMs('2026-01-01T00:00:00.000Z'), Date.parse('2026-01-01T00:00:00.000Z'));
  assert.equal(getTimestampMs(undefined), 0);
  assert.equal(getTimestampMs(null), 0);
});

test('sortTicketsByUpdatedDesc sorts newest first and falls back to createdAt', () => {
  const t1 = makeTicket({ id: 't1', updatedAt: fakeTs(1000) });
  const t2 = makeTicket({ id: 't2', updatedAt: undefined, createdAt: fakeTs(3000) });
  const t3 = makeTicket({ id: 't3', updatedAt: fakeTs(2000) });
  const sorted = sortTicketsByUpdatedDesc([t1, t2, t3]);
  assert.deepEqual(
    sorted.map((t) => t.id),
    ['t2', 't3', 't1'],
  );
});

test('mergeAndSortTickets preserves unconfirmed new ticket and lets snapshot override on match', () => {
  const older = makeTicket({ id: 't1', title: 'Existing', updatedAt: fakeTs(1000) });
  const pendingNew = makeTicket({ id: 't2', title: 'Local pending', updatedAt: fakeTs(2000) });

  // Stale snapshot omits t2 -> t2 remains visible at top
  const mergedBeforeConfirm = mergeAndSortTickets([older], [pendingNew]);
  assert.deepEqual(
    mergedBeforeConfirm.map((t) => t.id),
    ['t2', 't1'],
  );

  // Server snapshot includes t2 with updated status -> snapshot wins
  const confirmedNew = makeTicket({
    id: 't2',
    title: 'Server confirmed',
    status: 'in_progress',
    updatedAt: fakeTs(2500),
  });
  const mergedAfterConfirm = mergeAndSortTickets([older, confirmedNew], [pendingNew]);
  assert.equal(mergedAfterConfirm.length, 2);
  assert.equal(mergedAfterConfirm[0].id, 't2');
  assert.equal(mergedAfterConfirm[0].title, 'Server confirmed');
  assert.equal(mergedAfterConfirm[0].status, 'in_progress');
});

test('filterUnconfirmedPending removes IDs confirmed by snapshot', () => {
  const p1 = makeTicket({ id: 't1' });
  const p2 = makeTicket({ id: 't2' });
  const remaining = filterUnconfirmedPending([p1, p2], [makeTicket({ id: 't1' })]);
  assert.deepEqual(
    remaining.map((t) => t.id),
    ['t2'],
  );
});
