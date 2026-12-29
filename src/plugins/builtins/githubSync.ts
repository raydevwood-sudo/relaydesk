import type { RelayPlugin } from '../types';

export const githubSyncPlugin: RelayPlugin = {
  id: 'github-sync',
  name: 'GitHub Issues Sync',
  version: '1.0.0',
  category: 'git-sync',
  description: 'Push queued tickets to GitHub Issues and ingest HMAC-verified status/comment webhooks bi-directionally.',
  capabilities: ['Create & update GitHub issues', 'Label mapping', 'Inbound webhook status sync'],
  requiredServerSecrets: ['GITHUB_TOKEN', 'GITHUB_WEBHOOK_SECRET'],
  configFields: [
    {
      key: 'defaultRepo',
      label: 'Default repository',
      type: 'text',
      placeholder: 'owner/repository',
      helpText: 'Fallback repo when a project does not specify its own GitHub repository.',
    },
    {
      key: 'labelPrefix',
      label: 'Label prefix',
      type: 'text',
      placeholder: 'relaydesk',
      helpText: 'Short prefix applied to synced GitHub issue labels.',
    },
    {
      key: 'autoPushUrgent',
      label: 'Auto-push urgent incidents',
      type: 'boolean',
      helpText: 'Flag urgent tickets for immediate push to GitHub upon triage.',
    },
  ],
  defaultConfig: {
    id: 'github-sync',
    enabled: true,
    defaultRepo: '',
    labelPrefix: 'relaydesk',
    autoPushUrgent: false,
  },
  isServerReady: (status) => Boolean(status?.github.tokenConfigured),
  async pushTicket(ticket, ctx) {
    const repo = (ctx.project?.gitRepo || ctx.config.defaultRepo || '').trim();
    if (!repo) {
      return {
        configured: false,
        provider: 'github',
        error: 'Set a GitHub repository (owner/repo) on this project or in the GitHub Sync plugin.',
      };
    }

    const resp = await fetch('/api/plugins/github/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.idToken}`,
      },
      body: JSON.stringify({
        repo,
        ticketKey: ticket.ticketKey,
        title: ticket.title,
        description: ticket.description,
        status: ticket.status,
        priority: ticket.priority,
        category: ticket.category,
        queue: ticket.queue,
        orgName: ctx.orgName || ticket.orgId,
        orgSlug: ctx.orgSlug || ticket.orgId,
        reporterName: ticket.reporterName,
        reporterEmail: ctx.reporterEmail || '',
        existingIssueNumber: ticket.gitProvider === 'github' ? ticket.gitIssueNumber : 0,
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { configured: true, synced: false, provider: 'github', error: data.error || 'GitHub push failed.' };
    }
    return data;
  },
};
