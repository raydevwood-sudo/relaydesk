import type {
  IntegrationServerStatus,
  PluginConfig,
  Project,
  Ticket,
  TicketQueue,
} from '../lib/types';

export type PluginCategory = 'git-sync' | 'routing' | 'notification' | 'workflow';

export interface PluginFieldSchema {
  key: keyof Pick<
    PluginConfig,
    | 'defaultRepo'
    | 'labelPrefix'
    | 'autoPushUrgent'
    | 'autoRouteUrgentToFixQueue'
    | 'webhookUrl'
    | 'notifyOnCreate'
    | 'notifyOnStatusChange'
  >;
  label: string;
  type: 'text' | 'boolean';
  placeholder?: string;
  helpText?: string;
}

export interface PluginHookContext {
  idToken: string;
  config: PluginConfig;
  project?: Project;
  orgName?: string;
  orgSlug?: string;
  reporterEmail?: string;
  serverStatus?: IntegrationServerStatus | null;
}

export interface PluginPushResult {
  configured: boolean;
  synced?: boolean;
  provider?: 'github' | 'gitlab';
  issueNumber?: number;
  issueUrl?: string;
  message?: string;
  error?: string;
}

export interface PluginPullResult {
  configured: boolean;
  synced?: boolean;
  provider?: 'github' | 'gitlab';
  issueNumber?: number;
  issueUrl?: string;
  githubState?: string;
  labels?: string[];
  projectStatuses?: string[];
  projectScopeWarning?: boolean;
  mappedStatus?: Ticket['status'];
  statusSource?: 'github_state' | 'project_status' | 'label' | 'default';
  matchedValue?: string;
  message?: string;
  error?: string;
}

export interface TicketRoutingDecision {
  queue?: TicketQueue;
  labelsToAdd?: string[];
  autoPush?: boolean;
}

export interface RelayPlugin {
  id: string;
  name: string;
  version: string;
  category: PluginCategory;
  description: string;
  capabilities: string[];
  requiredServerSecrets: string[];
  configFields: PluginFieldSchema[];
  defaultConfig: Omit<PluginConfig, 'updatedBy' | 'updatedAt'>;
  routeTicket?: (ticket: Pick<Ticket, 'title' | 'description' | 'category' | 'priority'>, config: PluginConfig) => TicketRoutingDecision;
  pushTicket?: (ticket: Ticket, ctx: PluginHookContext) => Promise<PluginPushResult>;
  pullTicket?: (ticket: Ticket, ctx: PluginHookContext) => Promise<PluginPullResult>;
  onTicketEvent?: (event: 'ticket.created' | 'ticket.status_changed', ticket: Ticket, ctx: PluginHookContext) => Promise<{ ok: boolean; detail?: string }>;
  isServerReady?: (status: IntegrationServerStatus | null) => boolean;
}
