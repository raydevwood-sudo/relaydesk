import type { RelayPlugin } from '../types';

export const gitlabSyncPlugin: RelayPlugin = {
  id: 'gitlab-sync',
  name: 'GitLab Issues Sync',
  version: '1.0.0',
  category: 'git-sync',
  description: 'Mirror tickets to GitLab.com or self-hosted GitLab instances with token-verified webhook callbacks.',
  capabilities: ['Create & close GitLab issues', 'Custom HTTPS instance support', 'Webhook note ingestion'],
  requiredServerSecrets: ['GITLAB_TOKEN', 'GITLAB_WEBHOOK_SECRET'],
  configFields: [
    {
      key: 'defaultRepo',
      label: 'Default project path',
      type: 'text',
      placeholder: 'group/project',
      helpText: 'Fallback GitLab namespace/project when not set on the project record.',
    },
    {
      key: 'autoPushUrgent',
      label: 'Auto-push urgent incidents',
      type: 'boolean',
      helpText: 'Automatically queue urgent issues for GitLab push.',
    },
  ],
  defaultConfig: {
    id: 'gitlab-sync',
    enabled: false,
    defaultRepo: '',
    autoPushUrgent: false,
  },
  isServerReady: (status) => Boolean(status?.gitlab.tokenConfigured),
  async pushTicket(ticket, ctx) {
    const repo = (ctx.project?.gitRepo || ctx.config.defaultRepo || '').trim();
    if (!repo) {
      return {
        configured: false,
        provider: 'gitlab',
        error: 'Set a GitLab project path (group/project) on this project or in the GitLab Sync plugin.',
      };
    }

    const resp = await fetch('/api/plugins/gitlab/push', {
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
        existingIssueNumber: ticket.gitProvider === 'gitlab' ? ticket.gitIssueNumber : 0,
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { configured: true, synced: false, provider: 'gitlab', error: data.error || 'GitLab push failed.' };
    }
    return data;
  },
};
