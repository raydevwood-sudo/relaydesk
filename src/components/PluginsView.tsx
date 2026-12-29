import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { auth } from '../lib/firebase';
import { savePluginConfig, updateTicketOperator } from '../lib/dataService';
import type {
  IntegrationServerStatus,
  PluginConfig,
  SyncWebhookEvent,
  Ticket,
} from '../lib/types';
import { pluginRegistry } from '../plugins';
import { formatRelativeTime } from './StatusText';

interface PluginsViewProps {
  adminUid: string;
  pluginConfigs: Record<string, PluginConfig>;
  tickets: Ticket[];
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function PluginsView({ adminUid, pluginConfigs, tickets, onNotify }: PluginsViewProps) {
  const plugins = pluginRegistry.getAll();
  const [serverStatus, setServerStatus] = useState<IntegrationServerStatus | null>(null);
  const [events, setEvents] = useState<SyncWebhookEvent[]>([]);
  const [drafts, setDrafts] = useState<Record<string, PluginConfig>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const loadServerMeta = async () => {
    if (!auth.currentUser) return;
    setLoadingEvents(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const [sResp, eResp] = await Promise.all([
        fetch('/api/status', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/webhooks/events', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (sResp.ok) setServerStatus(await sResp.json());
      if (eResp.ok) {
        const json = await eResp.json();
        setEvents(json.events || []);
      }
    } catch {
      // Ignore transient network issue in status refresh
    } finally {
      setLoadingEvents(false);
    }
  };

  useEffect(() => {
    void loadServerMeta();
  }, []);

  const getDraft = (id: string): PluginConfig => {
    const plugin = pluginRegistry.getById(id)!;
    return drafts[id] || pluginConfigs[id] || { ...plugin.defaultConfig, updatedBy: adminUid };
  };

  const updateDraft = (id: string, patch: Partial<PluginConfig>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...getDraft(id), ...patch },
    }));
  };

  const handleSave = async (id: string) => {
    const cfg = getDraft(id);
    setSavingId(id);
    try {
      await savePluginConfig(adminUid, {
        id: cfg.id,
        enabled: cfg.enabled,
        defaultRepo: cfg.defaultRepo,
        labelPrefix: cfg.labelPrefix,
        autoPushUrgent: cfg.autoPushUrgent,
        autoRouteUrgentToFixQueue: cfg.autoRouteUrgentToFixQueue,
        webhookUrl: cfg.webhookUrl,
        notifyOnCreate: cfg.notifyOnCreate,
        notifyOnStatusChange: cfg.notifyOnStatusChange,
      });
      onNotify(`Saved ${pluginRegistry.getById(id)?.name || id} settings.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save plugin config.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const applyWebhookEvent = async (evt: SyncWebhookEvent) => {
    const match = tickets.find(
      (t) => t.gitProvider === evt.provider && t.gitIssueNumber === evt.issueNumber,
    );
    if (!match) {
      onNotify(`No linked RelayDesk ticket found for ${evt.provider} #${evt.issueNumber}.`, 'error');
      return;
    }
    try {
      await updateTicketOperator(match.id, { status: evt.mappedStatus });
      onNotify(`Synced ${match.ticketKey} status to ${evt.mappedStatus.replace('_', ' ')}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to apply sync update.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid lg:grid-cols-2 gap-5">
        {plugins.map((plugin) => {
          const cfg = getDraft(plugin.id);
          const ready = plugin.isServerReady ? plugin.isServerReady(serverStatus) : true;
          return (
            <div key={plugin.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{plugin.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {plugin.category} · v{plugin.version}
                      {plugin.requiredServerSecrets.length > 0 && (
                        <>
                          {' · '}
                          <span className={ready ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                            {ready ? 'Server secret ready' : 'Needs server secret'}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateDraft(plugin.id, { enabled: !cfg.enabled })}
                    className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      cfg.enabled
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {cfg.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <p className="mt-3 text-sm text-slate-600 leading-relaxed">{plugin.description}</p>
                <p className="mt-2 text-xs text-slate-500">
                  {plugin.capabilities.join(' · ')}
                </p>

                {plugin.requiredServerSecrets.length > 0 && (
                  <div className="mt-3 text-xs text-slate-500 space-y-1">
                    <p className="font-medium text-slate-600">Required server secrets (exact uppercase):</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {plugin.requiredServerSecrets.map((key) => {
                        const present =
                          key === 'GITHUB_TOKEN'
                            ? serverStatus?.github.tokenConfigured
                            : key === 'GITHUB_WEBHOOK_SECRET'
                              ? serverStatus?.github.webhookSecretConfigured
                              : key === 'GITLAB_TOKEN'
                                ? serverStatus?.gitlab.tokenConfigured
                                : key === 'GITLAB_WEBHOOK_SECRET'
                                  ? serverStatus?.gitlab.webhookSecretConfigured
                                  : key === 'RELAY_WEBHOOK_SIGNING_SECRET'
                                    ? serverStatus?.webhook.signingSecretConfigured
                                    : key === 'GEMINI_API_KEY'
                                      ? serverStatus?.gemini?.apiKeyConfigured
                                      : undefined;
                        return (
                          <span key={key} className="font-mono text-slate-700">
                            {key}:{' '}
                            <span
                              className={
                                present === true
                                  ? 'text-emerald-700 font-medium font-sans'
                                  : present === false
                                    ? 'text-amber-700 font-medium font-sans'
                                    : 'text-slate-400 font-sans'
                              }
                            >
                              {present === true ? 'Detected' : present === false ? 'Missing' : 'Checking'}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {plugin.configFields.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                    {plugin.configFields.map((field) =>
                      field.type === 'text' ? (
                        <div key={field.key}>
                          <label className="block text-xs font-medium text-slate-700 mb-1">{field.label}</label>
                          <input
                            type="text"
                            value={String(cfg[field.key] ?? '')}
                            onChange={(e) => updateDraft(plugin.id, { [field.key]: e.target.value })}
                            placeholder={field.placeholder}
                            className="w-full px-3 py-1.5 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                          {field.helpText && <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>}
                        </div>
                      ) : (
                        <label key={field.key} className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(cfg[field.key])}
                            onChange={(e) => updateDraft(plugin.id, { [field.key]: e.target.checked })}
                            className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span>
                            <span className="block text-xs font-medium text-slate-800">{field.label}</span>
                            {field.helpText && <span className="block text-xs text-slate-500">{field.helpText}</span>}
                          </span>
                        </label>
                      ),
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  disabled={savingId === plugin.id}
                  onClick={() => void handleSave(plugin.id)}
                  className="px-4 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingId === plugin.id ? 'Saving...' : 'Save plugin settings'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inbound Verified Webhook Events Inbox */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Inbound Git webhook queue</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Endpoints: <span className="font-mono">/api/webhooks/github</span> · <span className="font-mono">/api/webhooks/gitlab</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadServerMeta()}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {events.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">
            No signed Git webhook events received yet. Once you add your GitHub or GitLab webhook secret in server secrets and point a repository webhook here, inbound issue updates appear in real time for one-click sync.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {events.map((evt) => (
              <li key={evt.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">
                    <span className="font-mono text-slate-500 mr-1.5">{evt.provider} #{evt.issueNumber}</span>
                    {evt.title}
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    {evt.repo} · {evt.action} → {evt.mappedStatus.replace('_', ' ')} · {formatRelativeTime(evt.receivedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void applyWebhookEvent(evt)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  Apply to ticket
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Extension Contract Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-sm font-semibold text-slate-900">Building your own plugin</h2>
        <p className="mt-1.5 text-xs text-slate-600 leading-relaxed max-w-2xl">
          RelayDesk isolates every integration behind the typed <span className="font-mono">RelayPlugin</span> contract in <span className="font-mono">src/plugins/types.ts</span>. To add Linear, Jira, Slack, email digests, or SLA timers later, create one module implementing <span className="font-mono">routeTicket</span>, <span className="font-mono">pushTicket</span>, or <span className="font-mono">onTicketEvent</span> and register it in <span className="font-mono">src/plugins/index.ts</span>.
        </p>
        <pre className="mt-3 p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`pluginRegistry.register({
  id: 'linear-sync',
  name: 'Linear Sync',
  category: 'git-sync',
  routeTicket: (ticket, cfg) => ({ queue: ticket.priority === 'urgent' ? 'fix-queue' : 'backlog' }),
  pushTicket: async (ticket, ctx) => fetch('/api/plugins/linear/push', { ... }),
  onTicketEvent: async (event, ticket, ctx) => { /* outbound alert */ },
});`}
        </pre>
      </section>
    </div>
  );
}
