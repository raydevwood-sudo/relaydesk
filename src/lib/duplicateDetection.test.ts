import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDuplicateMap,
  buildDuplicateRejectionReason,
  computeTicketSimilarity,
  findDashboardDuplicatePairs,
  findDuplicateCandidates,
  tokenizeTicketText,
} from './duplicateDetection';
import type { Ticket } from './types';

function makeTicket(overrides: Partial<Ticket>): Ticket {
  return {
    id: overrides.id ?? 't-1',
    ticketKey: overrides.ticketKey ?? 'MYR-1',
    orgId: overrides.orgId ?? 'org-a',
    projectId: overrides.projectId ?? 'proj-1',
    title: overrides.title ?? 'Sample ticket',
    description: overrides.description ?? '',
    category: overrides.category ?? 'bug',
    queue: overrides.queue ?? 'intake',
    priority: overrides.priority ?? 'medium',
    status: overrides.status ?? 'open',
    reporterUid: 'u-1',
    reporterName: 'Tech',
    labels: overrides.labels ?? [],
    gitProvider: overrides.gitProvider ?? 'none',
    gitIssueNumber: overrides.gitIssueNumber ?? 0,
    gitIssueUrl: overrides.gitIssueUrl ?? '',
    gitSyncState: overrides.gitSyncState ?? 'not_synced',
    commentCount: 0,
    createdAt: overrides.createdAt,
    updatedAt: overrides.updatedAt,
    ...overrides,
  };
}

test('tokenizeTicketText strips punctuation and generic stop words', () => {
  const tokens = tokenizeTicketText('The driver login error on Safari is failing!');
  assert.ok(tokens.has('driver'));
  assert.ok(tokens.has('login'));
  assert.ok(tokens.has('safari'));
  assert.ok(!tokens.has('the'));
  assert.ok(!tokens.has('error'));
  assert.ok(!tokens.has('failing'));
});

test('computeTicketSimilarity detects likely same-org and cross-org duplicates inside same project', () => {
  const a = makeTicket({
    id: 'a',
    ticketKey: 'MYR-10',
    orgId: 'org-a',
    title: 'Driver GPS map freezes on iOS checkout',
    description: 'After confirming pickup the GPS map stops updating on iOS 18.',
  });
  const b = makeTicket({
    id: 'b',
    ticketKey: 'MYR-11',
    orgId: 'org-b',
    title: 'GPS map freezes for driver on iOS checkout',
    description: 'Map stops refreshing after driver confirms pickup on iOS.',
  });
  const c = makeTicket({
    id: 'c',
    ticketKey: 'MYR-12',
    orgId: 'org-a',
    projectId: 'proj-2',
    title: 'Driver GPS map freezes on iOS checkout',
  });

  const simAB = computeTicketSimilarity(a, b);
  assert.equal(simAB.isLikely, true);
  assert.equal(simAB.sameOrg, false);
  assert.equal(simAB.confidence, 'high');
  assert.ok(simAB.sharedTerms.includes('gps'));
  assert.ok(simAB.sharedTerms.includes('map'));

  const simAC = computeTicketSimilarity(a, c);
  assert.equal(simAC.isLikely, false);
  assert.equal(simAC.score, 0);
});

test('computeTicketSimilarity avoids false positives on a single shared word', () => {
  const a = makeTicket({
    id: 'a',
    title: 'Invoice export CSV formatting mismatch',
    description: 'Columns shift slightly when opening in Excel.',
  });
  const b = makeTicket({
    id: 'b',
    title: 'Driver password reset email delayed',
    description: 'Takes ten minutes to export token link.',
  });

  const sim = computeTicketSimilarity(a, b);
  assert.equal(sim.isLikely, false);
});

test('findDuplicateCandidates excludes self, rejected, and other projects while keeping searchable non-matches', () => {
  const target = makeTicket({
    id: 'target',
    ticketKey: 'MYR-20',
    orgId: 'org-a',
    title: 'CSV invoice export drops decimals',
  });
  const likely = makeTicket({
    id: 'likely',
    ticketKey: 'MYR-15',
    orgId: 'org-a',
    title: 'Invoice CSV export rounding drops decimals',
  });
  const unrelated = makeTicket({
    id: 'unrelated',
    ticketKey: 'MYR-09',
    orgId: 'org-b',
    title: 'Webhook timeout on fleet archive',
  });
  const rejected = makeTicket({
    id: 'rejected',
    ticketKey: 'MYR-08',
    orgId: 'org-a',
    status: 'rejected',
    title: 'CSV invoice export drops decimals',
  });
  const otherProject = makeTicket({
    id: 'other',
    ticketKey: 'OTH-1',
    projectId: 'proj-2',
    title: 'CSV invoice export drops decimals',
  });

  const candidates = findDuplicateCandidates(target, [
    target,
    unrelated,
    rejected,
    otherProject,
    likely,
  ]);

  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].ticket.id, 'likely');
  assert.equal(candidates[0].isLikely, true);
  assert.equal(candidates[1].ticket.id, 'unrelated');
  assert.equal(candidates[1].isLikely, false);
});

test('findDashboardDuplicatePairs ignores closed, rejected, and resolved-vs-resolved pairs', () => {
  const openA = makeTicket({
    id: 'openA',
    ticketKey: 'MYR-1',
    orgId: 'org-a',
    title: 'SSO login redirect loop on Chrome',
  });
  const openB = makeTicket({
    id: 'openB',
    ticketKey: 'MYR-2',
    orgId: 'org-b',
    title: 'Chrome SSO login redirect loop',
  });
  const closed = makeTicket({
    id: 'closed',
    ticketKey: 'MYR-3',
    orgId: 'org-a',
    status: 'closed',
    title: 'SSO login redirect loop on Chrome',
  });
  const resolvedA = makeTicket({
    id: 'resA',
    ticketKey: 'MYR-4',
    orgId: 'org-a',
    status: 'resolved',
    title: 'Billing PDF font overlap',
  });
  const resolvedB = makeTicket({
    id: 'resB',
    ticketKey: 'MYR-5',
    orgId: 'org-a',
    status: 'resolved',
    title: 'Billing PDF font overlap',
  });

  const pairs = findDashboardDuplicatePairs([openA, openB, closed, resolvedA, resolvedB]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].a.id, 'openA');
  assert.equal(pairs[0].b.id, 'openB');
  assert.equal(pairs[0].sameOrg, false);

  const map = buildDuplicateMap(pairs);
  assert.equal(map.get('openA')?.hasCrossOrg, true);
  assert.equal(map.get('openA')?.hasSameOrg, false);
  assert.equal(map.get('openB')?.topMatchKey, 'MYR-1');
  assert.equal(map.get('openB')?.count, 1);
});

test('buildDuplicateRejectionReason links same-org key and never leaks cross-org key or title', () => {
  const target = makeTicket({
    ticketKey: 'ACME-402',
    title: 'Payroll webhook fails for Acme Corp',
    gitSyncState: 'synced',
    gitIssueNumber: 88,
  });

  const sameOrgReason = buildDuplicateRejectionReason(target, true);
  assert.ok(sameOrgReason.includes('ACME-402'));
  assert.ok(sameOrgReason.includes('Payroll webhook fails for Acme Corp'));

  const sameOrgWithCustom = buildDuplicateRejectionReason(target, true, {
    matchReason: 'Same webhook retry bug.',
  });
  assert.equal(sameOrgWithCustom, 'Duplicate of ACME-402: Same webhook retry bug.');

  const crossOrgReason = buildDuplicateRejectionReason(target, false);
  assert.ok(!crossOrgReason.includes('ACME-402'));
  assert.ok(!crossOrgReason.includes('Payroll webhook'));
  assert.ok(!crossOrgReason.includes('Acme'));
  assert.ok(crossOrgReason.includes('#88'));

  const crossOrgNoGit = buildDuplicateRejectionReason(
    makeTicket({ ticketKey: 'ACME-402', title: 'Secret title', gitSyncState: 'not_synced', gitIssueNumber: 0 }),
    false,
  );
  assert.ok(!crossOrgNoGit.includes('ACME-402'));
  assert.ok(!crossOrgNoGit.includes('Secret title'));
  assert.ok(!crossOrgNoGit.includes('#'));
});
