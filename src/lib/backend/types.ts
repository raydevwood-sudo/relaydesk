import type {
  ClientOrg,
  GitProvider,
  Membership,
  PluginConfig,
  Project,
  Ticket,
  TicketAttachment,
  TicketCategory,
  TicketComment,
  TicketPriority,
  TicketQueue,
} from '../types';
import type { BackendProvider } from './config';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

export interface CreateTicketInput {
  project: Project;
  orgId: string;
  reporterUid: string;
  reporterName: string;
  isAdmin: boolean;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  requestedQueue?: TicketQueue;
  pluginConfigs: Record<string, PluginConfig>;
}

export interface CreateTicketResult {
  id: string;
  ticketKey: string;
  routedQueue: TicketQueue;
  autoPush: boolean;
  ticket: Ticket;
}

export type OperatorTicketUpdates = Partial<
  Pick<
    Ticket,
    | 'title'
    | 'description'
    | 'category'
    | 'priority'
    | 'queue'
    | 'status'
    | 'gitProvider'
    | 'gitIssueNumber'
    | 'gitIssueUrl'
    | 'gitSyncState'
    | 'labels'
    | 'rejectionReason'
    | 'duplicateOfKey'
  >
>;

export interface RelayBackend {
  readonly provider: BackendProvider;
  readonly operatorEmail: string;

  // Connection & Auth
  testConnection(): Promise<void>;
  subscribeAuth(cb: (user: AppUser | null) => void): () => void;
  getCurrentUser(): AppUser | null;
  getAuthToken(): Promise<string | null>;
  signInWithGoogle(): Promise<void>;
  signInWithPassword(email: string, password: string): Promise<void>;
  signUpWithPassword(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<void>;
  signOut(): Promise<void>;
  syncUserProfile(user: AppUser): Promise<void>;
  resolveUserRole(user: AppUser): Promise<{ isAdmin: boolean; membership: Membership | null }>;

  // Real-time Subscriptions
  subscribeOrgs(
    opts: { isAdmin: boolean; userOrgId: string | null },
    onData: (orgs: ClientOrg[]) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribeProjects(
    opts: { isAdmin: boolean; userOrgId: string | null },
    onData: (projects: Project[]) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribeTickets(
    opts: { isAdmin: boolean; userOrgId: string | null },
    onData: (tickets: Ticket[]) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribeMemberships(
    onData: (memberships: Membership[]) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribePlugins(
    adminUid: string,
    onData: (configs: Record<string, PluginConfig>) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribeComments(
    opts: { ticketId: string; orgId: string; isAdmin: boolean },
    onData: (comments: TicketComment[]) => void,
    onError?: (err: unknown) => void,
  ): () => void;
  subscribeAttachments(
    opts: { ticketId: string; orgId: string; isAdmin: boolean },
    onData: (attachments: TicketAttachment[]) => void,
    onError?: (message: string) => void,
  ): () => void;

  // Mutations
  createOrg(adminUid: string, input: { name: string; primaryDomain?: string }): Promise<string>;
  createProject(
    adminUid: string,
    input: {
      name: string;
      key: string;
      description: string;
      orgIds: string[];
      gitProvider: GitProvider;
      gitRepo: string;
    },
  ): Promise<string>;
  updateProjectGitBinding(projectId: string, gitProvider: GitProvider, gitRepo: string): Promise<void>;
  updateProjectSharedOrgs(projectId: string, orgIds: string[]): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
  getReporterEmailForAdmin(uid: string): Promise<string>;
  assignMembership(
    adminUid: string,
    input: { uid: string; orgId: string; displayName: string; role: 'tier1' | 'lead'; active: boolean },
  ): Promise<void>;
  revokeMembership(targetUid: string): Promise<void>;
  createTicket(params: CreateTicketInput): Promise<CreateTicketResult>;
  updateTicketOperator(ticketId: string, updates: OperatorTicketUpdates): Promise<void>;
  updateTicketTier1(
    ticketId: string,
    updates: { description?: string; priority?: TicketPriority },
  ): Promise<void>;
  deleteTicket(ticketId: string): Promise<void>;
  addTicketComment(params: {
    ticket: Ticket;
    authorUid: string;
    authorName: string;
    authorRole: 'admin' | 'tier1' | 'git';
    body: string;
    source: 'portal' | 'github' | 'gitlab';
    visibility: 'public' | 'internal';
  }): Promise<void>;
  uploadTicketAttachment(params: {
    ticket: Pick<Ticket, 'id' | 'orgId'>;
    file: File;
    uploadedBy: string;
    uploadedByName: string;
  }): Promise<TicketAttachment>;
  deleteTicketAttachment(attachment: TicketAttachment): Promise<void>;
  savePluginConfig(
    adminUid: string,
    config: Omit<PluginConfig, 'updatedBy' | 'updatedAt'>,
  ): Promise<void>;
  seedStarterWorkspace(adminUid: string, adminName: string): Promise<boolean>;
}
