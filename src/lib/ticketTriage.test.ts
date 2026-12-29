import test from 'node:test';
import assert from 'node:assert/strict';
import type { Ticket } from './types';
import {
  buildTriageCandidates,
  isActiveTicket,
  isAiTriageEnabled,
  isClosedOrRejected,
  sanitizeTicketCheckResult,
} from './ticketTriage';

function makeTicket(overrides: Partial<Ticket> & { id: string }): Ticket {
  return {
    ticketKey: overrides.id.toUpperCase(),
    title: 'Sample ticket',
    description: 'Details',
    orgId: 'org-a',
    projectId: 'proj-1',
    reporterUid: 'u1',
    reporterName: 'Tech',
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

test('status helpers classify rejected tickets properly', () => {
  assert.equal(isClosedOrRejected('rejected'), true);
  assert.equal(isClosedOrRejected('closed'), true);
  assert.equal(isClosedOrRejected('open'), false);
  assert.equal(isActiveTicket('rejected'), false);
  assert.equal(isActiveTicket('resolved'), false);
  assert.equal(isActiveTicket('in_progress'), true);
});

test('buildTriageCandidates enforces org isolation and excludes self', () => {
  const list = [
    makeTicket({ id: 't1', orgId: 'org-a', projectId: 'proj-1' }),
    makeTicket({ id: 't2', orgId: 'org-b', projectId: 'proj-1' }),
    makeTicket({ id: 't3', orgId: 'org-a', projectId: 'proj-2' }),
    makeTicket({ id: 't4', orgId: 'org-a', projectId: 'proj-1' }),
  ];
  const candidates = buildTriageCandidates(list, {
    orgId: 'org-a',
    projectId: 'proj-1',
    excludeTicketId: 't1',
  });
  assert.deepEqual(
    candidates.map((c) => c.id),
    ['t4'],
  );
});

test('sanitizeTicketCheckResult strips hallucinated ticket IDs and deduplicates matches', () => {
  const candidates = [
    { id: 't1', ticketKey: 'FLT-101', title: 'CSV export timeout', status: 'in_progress' as const },
    { id: 't2', ticketKey: 'FLT-102', title: 'Alert filter', status: 'open' as const },
  ];
  const cleaned = sanitizeTicketCheckResult(
    {
      similarTickets: [
        { id: 't1', reason: 'Both mention CSV export timeouts.', confidence: 'high' },
        { id: 't1', reason: 'Duplicate match entry.', confidence: 'medium' },
        { id: 'fake-id', reason: 'Hallucinated ticket.', confidence: 'high' },
      ],
      multipleIssuesDetected: true,
      distinctIssues: ['CSV export timeout', 'SSO login loop'],
      suggestion: 'Consider splitting these two unrelated reports.',
    },
    candidates,
  );

  assert.equal(cleaned.similarTickets.length, 1);
  assert.equal(cleaned.similarTickets[0].id, 't1');
  assert.equal(cleaned.similarTickets[0].ticketKey, 'FLT-101');
  assert.equal(cleaned.similarTickets[0].confidence, 'high');
  assert.equal(cleaned.multipleIssuesDetected, true);
  assert.deepEqual(cleaned.distinctIssues, ['CSV export timeout', 'SSO login loop']);
});

test('sanitizeTicketCheckResult disables multi-issue flag when fewer than 2 issues provided', () => {
  const cleaned = sanitizeTicketCheckResult(
    {
      similarTickets: [],
      multipleIssuesDetected: true,
      distinctIssues: ['Only one issue'],
      suggestion: '',
    },
    [],
  );
  assert.equal(cleaned.multipleIssuesDetected, false);
  assert.deepEqual(cleaned.distinctIssues, []);
});

test('isAiTriageEnabled respects plugin enabled state and admin role', () => {
  assert.equal(isAiTriageEnabled({}, true), false);
  assert.equal(isAiTriageEnabled({ 'ai-triage': { enabled: false } }, true), false);
  assert.equal(isAiTriageEnabled({ 'ai-triage': { enabled: true } }, true), true);
  assert.equal(isAiTriageEnabled({ 'ai-triage': { enabled: true } }, false), false);
});
