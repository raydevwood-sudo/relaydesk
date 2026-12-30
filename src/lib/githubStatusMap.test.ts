import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGitHubRepoFromUrl,
  extractProjectStatusesFromGraphQL,
  mapGitHubToTicketStatus,
  normalizeGitHubRepo,
} from './githubStatusMap';

test('normalizeGitHubRepo strips .git and rejects invalid or traversal inputs', () => {
  assert.equal(normalizeGitHubRepo('octocat/relaydesk'), 'octocat/relaydesk');
  assert.equal(normalizeGitHubRepo(' octocat/relaydesk.git '), 'octocat/relaydesk');
  assert.equal(normalizeGitHubRepo('octocat/my.repo_1-2'), 'octocat/my.repo_1-2');
  assert.equal(normalizeGitHubRepo('../etc/passwd'), null);
  assert.equal(normalizeGitHubRepo('octocat/..'), null);
  assert.equal(normalizeGitHubRepo('octocat/repo/extra'), null);
  assert.equal(normalizeGitHubRepo('just-a-repo'), null);
});

test('extractGitHubRepoFromUrl parses github.com issue URLs safely', () => {
  assert.equal(
    extractGitHubRepoFromUrl('https://github.com/acme/web-portal/issues/42'),
    'acme/web-portal',
  );
  assert.equal(
    extractGitHubRepoFromUrl('https://evil.example.com/acme/web-portal/issues/42'),
    null,
  );
  assert.equal(extractGitHubRepoFromUrl('javascript:alert(1)'), null);
  assert.equal(extractGitHubRepoFromUrl(''), null);
});

test('mapGitHubToTicketStatus ignores priority:* labels so open issues stay open', () => {
  const result = mapGitHubToTicketStatus({
    state: 'open',
    labels: ['relaydesk', 'priority:medium', 'type:bug', 'org:acme'],
  });
  assert.deepEqual(result, { status: 'open', source: 'default' });
});

test('mapGitHubToTicketStatus maps GitHub Projects v2 statuses accurately', () => {
  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      labels: ['relaydesk', 'priority:high'],
      projectStatuses: ['In Progress'],
    }),
    { status: 'in_progress', source: 'project_status', matchedValue: 'In Progress' },
  );

  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      projectStatuses: ['In Review'],
    }),
    { status: 'in_review', source: 'project_status', matchedValue: 'In Review' },
  );

  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      projectStatuses: ['Done'],
    }),
    { status: 'resolved', source: 'project_status', matchedValue: 'Done' },
  );

  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      projectStatuses: ['Todo'],
    }),
    { status: 'triaged', source: 'project_status', matchedValue: 'Todo' },
  );
});

test('mapGitHubToTicketStatus maps issue labels when no project status is present', () => {
  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      labels: ['relaydesk', 'priority:high', 'in-progress'],
    }),
    { status: 'in_progress', source: 'label', matchedValue: 'in-progress' },
  );

  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'open',
      labels: ['status: in review'],
    }),
    { status: 'in_review', source: 'label', matchedValue: 'status: in review' },
  );
});

test('mapGitHubToTicketStatus prioritizes closed state over project status and labels', () => {
  assert.deepEqual(
    mapGitHubToTicketStatus({
      state: 'closed',
      projectStatuses: ['In Progress'],
      labels: ['in-progress'],
    }),
    { status: 'closed', source: 'github_state', matchedValue: 'closed' },
  );
});

test('extractProjectStatusesFromGraphQL reads Status field and falls back to custom stage fields', () => {
  const statuses = extractProjectStatusesFromGraphQL([
    {
      project: { title: 'Engineering Board' },
      fieldValueByName: { name: 'In Progress' },
    },
    {
      project: { title: 'Custom Board' },
      fieldValueByName: null,
      fieldValues: {
        nodes: [
          { name: 'High', field: { name: 'Priority' } },
          { name: 'In Review', field: { name: 'Workflow Stage' } },
        ],
      },
    },
  ]);
  assert.deepEqual(statuses, ['In Progress', 'In Review']);
});
