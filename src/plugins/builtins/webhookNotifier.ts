import type { RelayPlugin } from '../types';

export const webhookNotifierPlugin: RelayPlugin = {
  id: 'webhook-notifier',
  name: 'Outbound Webhook Alerts',
  version: '1.0.0',
  category: 'notification',
  description: 'Send HMAC-signed HTTPS event payloads to Slack, Discord, n8n, Zapier, or Make when tickets arrive or change status.',
  capabilities: ['Signed HTTPS webhooks', 'SSRF-protected proxy', 'Create & status events'],
  requiredServerSecrets: ['RELAY_WEBHOOK_SIGNING_SECRET'],
  configFields: [
    {
      key: 'webhookUrl',
      label: 'HTTPS webhook endpoint',
      type: 'text',
      placeholder: 'https://hooks.example.com/relaydesk',
      helpText: 'Only public HTTPS endpoints are permitted; local and private IPs are blocked server-side.',
    },
    {
      key: 'notifyOnCreate',
      label: 'Send event on ticket creation',
      type: 'boolean',
    },
    {
      key: 'notifyOnStatusChange',
      label: 'Send event on status change',
      type: 'boolean',
    },
  ],
  defaultConfig: {
    id: 'webhook-notifier',
    enabled: false,
    webhookUrl: '',
    notifyOnCreate: true,
    notifyOnStatusChange: true,
  },
  isServerReady: () => true,
  async onTicketEvent(event, ticket, ctx) {
    if (!ctx.config.webhookUrl?.trim()) return { ok: false, detail: 'No webhook URL configured.' };
    if (event === 'ticket.created' && !ctx.config.notifyOnCreate) return { ok: true };
    if (event === 'ticket.status_changed' && !ctx.config.notifyOnStatusChange) return { ok: true };

    const resp = await fetch('/api/plugins/webhook/dispatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.idToken}`,
      },
      body: JSON.stringify({
        webhookUrl: ctx.config.webhookUrl.trim(),
        event,
        data: {
          ticketKey: ticket.ticketKey,
          title: ticket.title,
          orgId: ticket.orgId,
          projectId: ticket.projectId,
          priority: ticket.priority,
          queue: ticket.queue,
          status: ticket.status,
        },
      }),
    });
    const result = await resp.json();
    return { ok: resp.ok && Boolean(result.dispatched), detail: result.error || `HTTP ${result.statusCode}` };
  },
};
