import type { RelayPlugin } from '../types';

export const autoRouterPlugin: RelayPlugin = {
  id: 'auto-router',
  name: 'Auto-Triage & Queue Router',
  version: '1.0.0',
  category: 'routing',
  description: 'Automatically classifies incoming requests, attaches concise labels, and routes urgent bugs straight to your fix queue.',
  capabilities: ['Keyword labeling', 'Priority-based queue routing', 'Zero external dependencies'],
  requiredServerSecrets: [],
  configFields: [
    {
      key: 'autoRouteUrgentToFixQueue',
      label: 'Route urgent & incident tickets straight to Fix Queue',
      type: 'boolean',
      helpText: 'Skips manual intake triage for critical outages so solo operators respond faster.',
    },
    {
      key: 'labelPrefix',
      label: 'Custom tag prefix',
      type: 'text',
      placeholder: 'auto',
      helpText: 'Optional prefix added to generated routing labels.',
    },
  ],
  defaultConfig: {
    id: 'auto-router',
    enabled: true,
    autoRouteUrgentToFixQueue: true,
    labelPrefix: '',
  },
  isServerReady: () => true,
  routeTicket(ticket, config) {
    const text = `${ticket.title} ${ticket.description}`.toLowerCase();
    const prefix = config.labelPrefix?.trim() ? `${config.labelPrefix.trim().toLowerCase()}:` : '';
    const labelsToAdd: string[] = [`${prefix}${ticket.category}`];

    if (/(login|auth|sso|password|token|session)/.test(text)) labelsToAdd.push(`${prefix}auth`);
    if (/(invoice|billing|stripe|payment|charge)/.test(text)) labelsToAdd.push(`${prefix}billing`);
    if (/(crash|500|outage|down|timeout|error)/.test(text)) labelsToAdd.push(`${prefix}stability`);
    if (/(export|csv|report|pdf)/.test(text)) labelsToAdd.push(`${prefix}reporting`);

    const isCritical = ticket.priority === 'urgent' || ticket.category === 'incident';
    return {
      queue: config.autoRouteUrgentToFixQueue && isCritical ? 'fix-queue' : ticket.category === 'feature' ? 'backlog' : 'intake',
      labelsToAdd,
      autoPush: isCritical,
    };
  },
};
