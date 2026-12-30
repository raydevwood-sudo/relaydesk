export type TimestampValue =
  | { toDate?: () => Date; toMillis?: () => number; seconds?: number }
  | Date
  | string;

export type TicketCategory = 'bug' | 'feature' | 'incident' | 'question';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketQueue = 'intake' | 'fix-queue' | 'backlog';
export type TicketStatus =
  | 'open'
  | 'triaged'
  | 'in_progress'
  | 'in_review'
  | 'resolved'
  | 'closed'
  | 'rejected';
export type GitProvider = 'none' | 'github' | 'gitlab';
export type GitSyncState = 'not_synced' | 'synced' | 'pending' | 'error';

export interface ClientOrg {
  id: string;
  name: string;
  slug: string;
  primaryDomain?: string;
  defaultProjectId?: string;
  createdBy: string;
  createdAt?: TimestampValue;
  updatedAt?: TimestampValue;
}

export interface Project {
  id: string;
  name: string;
  key: string;
  description: string;
  orgId: string;
  sharedOrgIds?: string[];
  gitProvider: GitProvider;
  gitRepo: string;
  status: 'active' | 'maintenance' | 'archived';
  ownerId: string;
  ticketCounter: number;
  createdAt?: TimestampValue;
  updatedAt?: TimestampValue;
}

export interface Ticket {
  id: string;
  ticketKey: string;
  title: string;
  description: string;
  orgId: string;
  projectId: string;
  reporterUid: string;
  reporterName: string;
  category: TicketCategory;
  priority: TicketPriority;
  queue: TicketQueue;
  status: TicketStatus;
  gitProvider: GitProvider;
  gitIssueNumber: number;
  gitIssueUrl: string;
  gitSyncState: GitSyncState;
  labels: string[];
  commentCount: number;
  rejectionReason?: string;
  duplicateOfKey?: string;
  createdAt?: TimestampValue;
  updatedAt?: TimestampValue;
}

export interface TicketComment {
  id: string;
  ticketId: string;
  orgId: string;
  authorUid: string;
  authorName: string;
  authorRole: 'admin' | 'tier1' | 'git';
  body: string;
  source: 'portal' | 'github' | 'gitlab';
  visibility: 'public' | 'internal';
  createdAt?: TimestampValue;
}

export interface TicketAttachment {
  id: string;
  ticketId: string;
  orgId: string;
  name: string;
  contentType: string;
  size: number;
  storagePath: string;
  downloadUrl: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: TimestampValue;
}

export interface Membership {
  uid: string;
  orgId: string;
  role: 'tier1' | 'lead';
  displayName: string;
  active: boolean;
  assignedBy: string;
  createdAt?: TimestampValue;
  updatedAt?: TimestampValue;
}

export interface PluginConfig {
  id: string;
  enabled: boolean;
  defaultRepo?: string;
  labelPrefix?: string;
  autoPushUrgent?: boolean;
  autoRouteUrgentToFixQueue?: boolean;
  webhookUrl?: string;
  notifyOnCreate?: boolean;
  notifyOnStatusChange?: boolean;
  updatedBy: string;
  updatedAt?: TimestampValue;
}

export interface SyncWebhookEvent {
  id: string;
  provider: 'github' | 'gitlab';
  eventType: string;
  repo: string;
  issueNumber: number;
  title: string;
  action: string;
  mappedStatus: 'open' | 'triaged' | 'in_progress' | 'in_review' | 'resolved' | 'closed';
  issueUrl: string;
  receivedAt: string;
  commentBody?: string;
  commentAuthor?: string;
}

export interface IntegrationServerStatus {
  github: {
    tokenConfigured: boolean;
    webhookSecretConfigured: boolean;
  };
  gitlab: {
    tokenConfigured: boolean;
    webhookSecretConfigured: boolean;
    baseUrl: string;
  };
  webhook: {
    signingSecretConfigured: boolean;
  };
  gemini?: {
    apiKeyConfigured: boolean;
  };
}

export type AppView = 'overview' | 'board' | 'orgs' | 'plugins' | 'portal' | 'new-request';

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  triaged: 'Triaged',
  in_progress: 'In Progress',
  in_review: 'In Review',
  resolved: 'Resolved',
  closed: 'Closed',
  rejected: 'Rejected',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const QUEUE_LABELS: Record<TicketQueue, string> = {
  intake: 'Intake',
  'fix-queue': 'Fix Queue',
  backlog: 'Backlog',
};

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  bug: 'Bug',
  feature: 'Feature',
  incident: 'Incident',
  question: 'Question',
};
