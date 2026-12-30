import { getBackend, type AppUser } from './backend';
import type {
  ClientOrg,
  GitProvider,
  Membership,
  PluginConfig,
  Project,
  Ticket,
  TicketAttachment,
  TicketCategory,
  TicketPriority,
  TicketQueue,
  TicketStatus,
} from './types';
import { pluginRegistry } from '../plugins';

export function getProjectOrgIds(project: Project): string[] {
  const list = Array.isArray(project.sharedOrgIds) ? project.sharedOrgIds : [];
  const merged = new Set<string>(list);
  if (project.orgId && project.orgId !== 'shared') {
    merged.add(project.orgId);
  }
  return Array.from(merged);
}

export function projectBelongsToOrg(project: Project, orgId: string): boolean {
  if (!orgId) return false;
  return project.orgId === orgId || Boolean(project.sharedOrgIds?.includes(orgId));
}

export function syncUserProfile(user: AppUser) {
  return getBackend().syncUserProfile(user);
}

export function createOrg(
  adminUid: string,
  input: { name: string; primaryDomain?: string },
): Promise<string> {
  return getBackend().createOrg(adminUid, input);
}

export function createProject(
  adminUid: string,
  input: {
    name: string;
    key: string;
    description: string;
    orgIds: string[];
    gitProvider: GitProvider;
    gitRepo: string;
  },
): Promise<string> {
  return getBackend().createProject(adminUid, input);
}

export function updateProjectGitBinding(
  projectId: string,
  gitProvider: GitProvider,
  gitRepo: string,
) {
  return getBackend().updateProjectGitBinding(projectId, gitProvider, gitRepo);
}

export function updateProjectSharedOrgs(projectId: string, orgIds: string[]) {
  return getBackend().updateProjectSharedOrgs(projectId, orgIds);
}

export function deleteProject(projectId: string) {
  return getBackend().deleteProject(projectId);
}

export function getReporterEmailForAdmin(uid: string): Promise<string> {
  return getBackend().getReporterEmailForAdmin(uid);
}

export function assignMembership(
  adminUid: string,
  input: { uid: string; orgId: string; displayName: string; role: 'tier1' | 'lead'; active: boolean },
) {
  return getBackend().assignMembership(adminUid, input);
}

export function revokeMembership(targetUid: string) {
  return getBackend().revokeMembership(targetUid);
}

export function createTicket(params: {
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
}): Promise<{ id: string; ticketKey: string; routedQueue: TicketQueue; autoPush: boolean; ticket: Ticket }> {
  return getBackend().createTicket(params);
}

export function updateTicketOperator(
  ticketId: string,
  updates: Partial<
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
  >,
) {
  return getBackend().updateTicketOperator(ticketId, updates);
}

export function updateTicketTier1(
  ticketId: string,
  updates: { description?: string; priority?: TicketPriority },
) {
  return getBackend().updateTicketTier1(ticketId, updates);
}

export function deleteTicket(ticketId: string) {
  return getBackend().deleteTicket(ticketId);
}

export function addTicketComment(params: {
  ticket: Ticket;
  authorUid: string;
  authorName: string;
  authorRole: 'admin' | 'tier1' | 'git';
  body: string;
  source: 'portal' | 'github' | 'gitlab';
  visibility: 'public' | 'internal';
}) {
  return getBackend().addTicketComment(params);
}

export function uploadTicketAttachment(params: {
  ticket: Pick<Ticket, 'id' | 'orgId'>;
  file: File;
  uploadedBy: string;
  uploadedByName: string;
}): Promise<TicketAttachment> {
  return getBackend().uploadTicketAttachment(params);
}

export function deleteTicketAttachment(attachment: TicketAttachment): Promise<void> {
  return getBackend().deleteTicketAttachment(attachment);
}

export function savePluginConfig(
  adminUid: string,
  config: Omit<PluginConfig, 'updatedBy' | 'updatedAt'>,
) {
  return getBackend().savePluginConfig(adminUid, config);
}

export function seedStarterWorkspace(adminUid: string, adminName: string): Promise<boolean> {
  return getBackend().seedStarterWorkspace(adminUid, adminName);
}

export function buildDefaultPluginMap(adminUid: string): Record<string, PluginConfig> {
  const map: Record<string, PluginConfig> = {};
  for (const p of pluginRegistry.getAll()) {
    map[p.id] = { ...p.defaultConfig, updatedBy: adminUid };
  }
  return map;
}

export function getOrgName(orgs: ClientOrg[], orgId: string): string {
  return orgs.find((o) => o.id === orgId)?.name || orgId;
}

export function getProject(projects: Project[], projectId: string): Project | undefined {
  return projects.find((p) => p.id === projectId);
}

export type { Membership, TicketStatus };
