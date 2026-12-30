import type { PluginConfig, Project, Ticket } from '../lib/types';
import type {
  PluginHookContext,
  PluginPullResult,
  PluginPushResult,
  RelayPlugin,
  TicketRoutingDecision,
} from './types';

class PluginRegistry {
  private plugins = new Map<string, RelayPlugin>();

  register(plugin: RelayPlugin): void {
    this.plugins.set(plugin.id, plugin);
  }

  getAll(): RelayPlugin[] {
    return Array.from(this.plugins.values());
  }

  getById(id: string): RelayPlugin | undefined {
    return this.plugins.get(id);
  }

  evaluateRouting(
    ticket: Pick<Ticket, 'title' | 'description' | 'category' | 'priority'>,
    configs: Record<string, PluginConfig>,
  ): TicketRoutingDecision {
    const labels = new Set<string>();
    let queue: TicketRoutingDecision['queue'];
    let autoPush = false;

    for (const plugin of this.plugins.values()) {
      const cfg = configs[plugin.id];
      if (!cfg?.enabled || !plugin.routeTicket) continue;
      const decision = plugin.routeTicket(ticket, cfg);
      if (decision.queue) queue = decision.queue;
      if (decision.autoPush) autoPush = true;
      for (const l of decision.labelsToAdd ?? []) labels.add(l);
    }

    return {
      queue,
      labelsToAdd: Array.from(labels),
      autoPush,
    };
  }

  async pushToProvider(
    providerId: 'github-sync' | 'gitlab-sync',
    ticket: Ticket,
    idToken: string,
    config: PluginConfig,
    project?: Project,
    meta?: { orgName?: string; orgSlug?: string; reporterEmail?: string },
  ): Promise<PluginPushResult> {
    const plugin = this.plugins.get(providerId);
    if (!plugin?.pushTicket) {
      return { configured: false, error: `Plugin "${providerId}" does not support issue pushing.` };
    }
    if (!config.enabled) {
      return { configured: false, error: `Enable the ${plugin.name} plugin first.` };
    }
    return plugin.pushTicket(ticket, {
      idToken,
      config,
      project,
      orgName: meta?.orgName,
      orgSlug: meta?.orgSlug,
      reporterEmail: meta?.reporterEmail,
    });
  }

  async pullFromProvider(
    providerId: 'github-sync' | 'gitlab-sync',
    ticket: Ticket,
    idToken: string,
    config: PluginConfig,
    project?: Project,
  ): Promise<PluginPullResult> {
    const plugin = this.plugins.get(providerId);
    if (!plugin?.pullTicket) {
      return { configured: false, error: `Plugin "${providerId}" does not support pulling status.` };
    }
    if (!config.enabled) {
      return { configured: false, error: `Enable the ${plugin.name} plugin first.` };
    }
    return plugin.pullTicket(ticket, {
      idToken,
      config,
      project,
    });
  }

  async emitEvent(
    event: 'ticket.created' | 'ticket.status_changed',
    ticket: Ticket,
    configs: Record<string, PluginConfig>,
    idToken: string,
  ): Promise<void> {
    const tasks: Promise<unknown>[] = [];
    for (const plugin of this.plugins.values()) {
      const cfg = configs[plugin.id];
      if (!cfg?.enabled || !plugin.onTicketEvent) continue;
      const ctx: PluginHookContext = { idToken, config: cfg };
      tasks.push(
        plugin.onTicketEvent(event, ticket, ctx).catch((err) => {
          console.warn(`Plugin ${plugin.id} hook error:`, err);
        }),
      );
    }
    await Promise.allSettled(tasks);
  }
}

export const pluginRegistry = new PluginRegistry();
