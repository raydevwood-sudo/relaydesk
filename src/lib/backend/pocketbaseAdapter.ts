import PocketBase, { type RecordModel } from 'pocketbase';
import {
  sanitizeAttachmentFilename,
  validateAttachmentFile,
} from '../attachments';
import { getTimestampMs } from '../ticketList';
import type {
  ClientOrg,
  GitProvider,
  Membership,
  PluginConfig,
  Project,
  Ticket,
  TicketAttachment,
  TicketComment,
  TicketPriority,
  TicketQueue,
} from '../types';
import { FIELD_LIMITS, normalizeLabels, sanitizeId, toSlug } from '../validation';
import { pluginRegistry } from '../../plugins';
import type {
  AppUser,
  CreateTicketInput,
  CreateTicketResult,
  OperatorTicketUpdates,
  RelayBackend,
} from './types';

function escapeFilterValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function toAppUser(record: RecordModel | null): AppUser | null {
  if (!record) return null;
  const email = typeof record.email === 'string' ? record.email : null;
  const displayName =
    (typeof record.name === 'string' && record.name.trim()) ||
    (email ? email.split('@')[0] : 'User');
  return {
    uid: record.id,
    email,
    displayName,
    photoURL: typeof record.avatar === 'string' && record.avatar ? record.avatar : null,
    emailVerified: true,
  };
}

function mapOrg(r: RecordModel): ClientOrg {
  return {
    id: String(r.slug || r.id),
    name: String(r.name || ''),
    slug: String(r.slug || r.id),
    primaryDomain: String(r.primaryDomain || ''),
    defaultProjectId: String(r.defaultProjectId || ''),
    createdBy: String(r.createdBy || ''),
    createdAt: r.created,
    updatedAt: r.updated,
  };
}

function mapProject(r: RecordModel): Project {
  const shared = Array.isArray(r.sharedOrgIds) ? r.sharedOrgIds.map(String) : [];
  return {
    id: String(r.projectKeyId || r.id),
    name: String(r.name || ''),
    key: String(r.key || 'PRJ'),
    description: String(r.description || ''),
    orgId: String(r.orgId || 'shared'),
    sharedOrgIds: shared,
    gitProvider: (r.gitProvider || 'none') as GitProvider,
    gitRepo: String(r.gitRepo || ''),
    status: (r.status || 'active') as Project['status'],
    ownerId: String(r.ownerId || ''),
    ticketCounter: Number(r.ticketCounter || 0),
    createdAt: r.created,
    updatedAt: r.updated,
  };
}

function mapTicket(r: RecordModel): Ticket {
  return {
    id: r.id,
    ticketKey: String(r.ticketKey || ''),
    title: String(r.title || ''),
    description: String(r.description || ''),
    orgId: String(r.orgId || ''),
    projectId: String(r.projectId || ''),
    reporterUid: String(r.reporterUid || ''),
    reporterName: String(r.reporterName || 'Support User'),
    category: (r.category || 'bug') as Ticket['category'],
    priority: (r.priority || 'medium') as Ticket['priority'],
    queue: (r.queue || 'intake') as Ticket['queue'],
    status: (r.status || 'open') as Ticket['status'],
    gitProvider: (r.gitProvider || 'none') as GitProvider,
    gitIssueNumber: Number(r.gitIssueNumber || 0),
    gitIssueUrl: String(r.gitIssueUrl || ''),
    gitSyncState: (r.gitSyncState || 'not_synced') as Ticket['gitSyncState'],
    labels: Array.isArray(r.labels) ? r.labels.map(String) : [],
    commentCount: Number(r.commentCount || 0),
    rejectionReason: typeof r.rejectionReason === 'string' ? r.rejectionReason : '',
    duplicateOfKey: typeof r.duplicateOfKey === 'string' ? r.duplicateOfKey : '',
    createdAt: r.created,
    updatedAt: r.updated,
  };
}

function mapMembership(r: RecordModel): Membership {
  return {
    uid: String(r.uid || r.id),
    orgId: String(r.orgId || ''),
    role: (r.role || 'tier1') as Membership['role'],
    displayName: String(r.displayName || 'Tier 1 Tech'),
    active: Boolean(r.active),
    assignedBy: String(r.assignedBy || ''),
    createdAt: r.created,
    updatedAt: r.updated,
  };
}

function mapPluginConfig(r: RecordModel): PluginConfig {
  return {
    id: String(r.pluginId || r.id),
    enabled: Boolean(r.enabled),
    defaultRepo: String(r.defaultRepo || ''),
    labelPrefix: String(r.labelPrefix || ''),
    autoPushUrgent: Boolean(r.autoPushUrgent),
    autoRouteUrgentToFixQueue: Boolean(r.autoRouteUrgentToFixQueue),
    webhookUrl: String(r.webhookUrl || ''),
    notifyOnCreate: Boolean(r.notifyOnCreate),
    notifyOnStatusChange: Boolean(r.notifyOnStatusChange),
    updatedBy: String(r.updatedBy || ''),
    updatedAt: r.updated,
  };
}

function mapComment(r: RecordModel): TicketComment {
  return {
    id: r.id,
    ticketId: String(r.ticketId || ''),
    orgId: String(r.orgId || ''),
    authorUid: String(r.authorUid || ''),
    authorName: String(r.authorName || 'User'),
    authorRole: (r.authorRole || 'tier1') as TicketComment['authorRole'],
    body: String(r.body || ''),
    source: (r.source || 'portal') as TicketComment['source'],
    visibility: (r.visibility || 'public') as TicketComment['visibility'],
    createdAt: r.created,
  };
}

function buildPbFileUrl(baseUrl: string, record: RecordModel, filename: string): string {
  if (!filename) return '';
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/api/files/${encodeURIComponent(record.collectionId || record.collectionName)}/${encodeURIComponent(record.id)}/${encodeURIComponent(filename)}`;
}

function mapAttachment(baseUrl: string, r: RecordModel): TicketAttachment {
  const filename = typeof r.file === 'string' ? r.file : '';
  const downloadUrl = filename ? buildPbFileUrl(baseUrl, r, filename) : String(r.downloadUrl || '');
  return {
    id: r.id,
    ticketId: String(r.ticketId || ''),
    orgId: String(r.orgId || ''),
    name: String(r.name || filename || 'attachment'),
    contentType: String(r.contentType || 'application/octet-stream'),
    size: Number(r.size || 0),
    storagePath: `${r.id}/${filename}`,
    downloadUrl,
    uploadedBy: String(r.uploadedBy || ''),
    uploadedByName: String(r.uploadedByName || 'User'),
    createdAt: r.created,
  };
}

function buildDefaultPluginMap(adminUid: string): Record<string, PluginConfig> {
  const map: Record<string, PluginConfig> = {};
  for (const p of pluginRegistry.getAll()) {
    map[p.id] = { ...p.defaultConfig, updatedBy: adminUid };
  }
  return map;
}

export function createPocketBaseBackend(
  baseUrl: string,
  operatorEmail: string,
): RelayBackend {
  const pb = new PocketBase(baseUrl);
  pb.autoCancellation(false);

  // Track PB record IDs for business-slug collections (orgs, projects, memberships, plugins)
  const orgRecordIds = new Map<string, string>();
  const projectRecordIds = new Map<string, string>();
  const membershipRecordIds = new Map<string, string>();
  const pluginRecordIds = new Map<string, string>();

  async function findProjectRecord(projectId: string): Promise<RecordModel | null> {
    const cached = projectRecordIds.get(projectId);
    if (cached) {
      try {
        return await pb.collection('projects').getOne(cached);
      } catch {
        projectRecordIds.delete(projectId);
      }
    }
    const list = await pb.collection('projects').getList(1, 1, {
      filter: `projectKeyId = "${escapeFilterValue(projectId)}" || id = "${escapeFilterValue(projectId)}"`,
    });
    const rec = list.items[0] || null;
    if (rec) projectRecordIds.set(projectId, rec.id);
    return rec;
  }

  function subscribeCollection(
    collectionName: string,
    fetchAll: () => Promise<void>,
    onError?: (err: unknown) => void,
  ): () => void {
    let active = true;
    let unsubFn: (() => Promise<void>) | null = null;

    const runFetch = () => {
      if (!active) return;
      void fetchAll().catch((err) => {
        if (active) onError?.(err);
      });
    };

    runFetch();
    pb.collection(collectionName)
      .subscribe('*', () => {
        runFetch();
      })
      .then((unsub) => {
        if (!active) {
          void unsub();
        } else {
          unsubFn = unsub;
        }
      })
      .catch(() => {
        // Fallback polling if SSE is blocked by a reverse proxy
        if (!active) return;
        const timer = window.setInterval(runFetch, 10_000);
        unsubFn = async () => window.clearInterval(timer);
      });

    return () => {
      active = false;
      if (unsubFn) {
        void unsubFn().catch(() => undefined);
      }
    };
  }

  return {
    provider: 'pocketbase',
    operatorEmail,

    async testConnection() {
      try {
        await pb.health.check();
      } catch (err) {
        console.warn('PocketBase health check failed:', err);
      }
    },

    subscribeAuth(cb) {
      // Emit current persisted auth state immediately
      cb(pb.authStore.isValid ? toAppUser(pb.authStore.record) : null);
      if (pb.authStore.isValid) {
        void pb
          .collection('users')
          .authRefresh()
          .then(() => cb(pb.authStore.isValid ? toAppUser(pb.authStore.record) : null))
          .catch(() => {
            pb.authStore.clear();
            cb(null);
          });
      }
      return pb.authStore.onChange(() => {
        cb(pb.authStore.isValid ? toAppUser(pb.authStore.record) : null);
      });
    },

    getCurrentUser() {
      return pb.authStore.isValid ? toAppUser(pb.authStore.record) : null;
    },

    async getAuthToken() {
      return pb.authStore.isValid && pb.authStore.token ? pb.authStore.token : null;
    },

    async signInWithGoogle() {
      await pb.collection('users').authWithOAuth2({ provider: 'google' });
    },

    async signInWithPassword(email: string, password: string) {
      await pb.collection('users').authWithPassword(email.trim(), password);
    },

    async signUpWithPassword({ email, password, displayName }) {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = displayName.trim().slice(0, FIELD_LIMITS.displayName) || cleanEmail.split('@')[0];
      await pb.collection('users').create({
        email: cleanEmail,
        password,
        passwordConfirm: password,
        name: cleanName,
      });
      await pb.collection('users').authWithPassword(cleanEmail, password);
    },

    async signOut() {
      pb.authStore.clear();
    },

    async syncUserProfile() {
      // PocketBase users collection already stores id, email, and name directly.
    },

    async resolveUserRole(user) {
      const record = pb.authStore.record;
      const roleFlag = typeof record?.role === 'string' && record.role === 'admin';
      const emailMatch = Boolean(
        user.email && user.email.toLowerCase() === operatorEmail.toLowerCase(),
      );
      const isAdmin = roleFlag || emailMatch;

      let membership: Membership | null = null;
      if (!isAdmin) {
        try {
          const res = await pb.collection('memberships').getList(1, 1, {
            filter: `uid = "${escapeFilterValue(user.uid)}"`,
          });
          if (res.items[0]) {
            membership = mapMembership(res.items[0]);
            membershipRecordIds.set(membership.uid, res.items[0].id);
          }
        } catch {
          membership = null;
        }
      }
      return { isAdmin, membership };
    },

    subscribeOrgs({ isAdmin, userOrgId }, onData, onError) {
      return subscribeCollection(
        'orgs',
        async () => {
          const filter = isAdmin || !userOrgId ? '' : `slug = "${escapeFilterValue(userOrgId)}"`;
          const res = await pb.collection('orgs').getList(1, 50, { filter });
          orgRecordIds.clear();
          const items = res.items.map((r) => {
            const mapped = mapOrg(r);
            orgRecordIds.set(mapped.id, r.id);
            return mapped;
          });
          onData(items);
        },
        onError,
      );
    },

    subscribeProjects({ isAdmin, userOrgId }, onData, onError) {
      return subscribeCollection(
        'projects',
        async () => {
          const res = await pb.collection('projects').getList(1, 50);
          projectRecordIds.clear();
          const all = res.items.map((r) => {
            const mapped = mapProject(r);
            projectRecordIds.set(mapped.id, r.id);
            return mapped;
          });
          if (isAdmin || !userOrgId) {
            onData(all);
          } else {
            onData(
              all.filter(
                (p) => p.orgId === userOrgId || Boolean(p.sharedOrgIds?.includes(userOrgId)),
              ),
            );
          }
        },
        onError,
      );
    },

    subscribeTickets({ isAdmin, userOrgId }, onData, onError) {
      return subscribeCollection(
        'tickets',
        async () => {
          const filter = isAdmin || !userOrgId ? '' : `orgId = "${escapeFilterValue(userOrgId)}"`;
          const res = await pb.collection('tickets').getList(1, 150, {
            filter,
            sort: '-updated',
          });
          onData(res.items.map(mapTicket));
        },
        onError,
      );
    },

    subscribeMemberships(onData, onError) {
      return subscribeCollection(
        'memberships',
        async () => {
          const res = await pb.collection('memberships').getList(1, 100);
          membershipRecordIds.clear();
          onData(
            res.items.map((r) => {
              const m = mapMembership(r);
              membershipRecordIds.set(m.uid, r.id);
              return m;
            }),
          );
        },
        onError,
      );
    },

    subscribePlugins(adminUid, onData, onError) {
      return subscribeCollection(
        'plugins',
        async () => {
          const res = await pb.collection('plugins').getList(1, 30);
          pluginRecordIds.clear();
          const defaults = buildDefaultPluginMap(adminUid);
          for (const r of res.items) {
            const cfg = mapPluginConfig(r);
            pluginRecordIds.set(cfg.id, r.id);
            defaults[cfg.id] = cfg;
          }
          onData(defaults);
        },
        onError,
      );
    },

    subscribeComments({ ticketId, orgId, isAdmin }, onData, onError) {
      return subscribeCollection(
        'comments',
        async () => {
          const parts = [`ticketId = "${escapeFilterValue(ticketId)}"`];
          if (!isAdmin) {
            parts.push(`orgId = "${escapeFilterValue(orgId)}"`);
            parts.push('visibility = "public"');
          }
          const res = await pb.collection('comments').getList(1, 60, {
            filter: parts.join(' && '),
            sort: 'created',
          });
          onData(res.items.map(mapComment));
        },
        onError,
      );
    },

    subscribeAttachments({ ticketId, orgId, isAdmin }, onData, onError) {
      return subscribeCollection(
        'attachments',
        async () => {
          const parts = [`ticketId = "${escapeFilterValue(ticketId)}"`];
          if (!isAdmin) {
            parts.push(`orgId = "${escapeFilterValue(orgId)}"`);
          }
          const res = await pb.collection('attachments').getList(1, 50, {
            filter: parts.join(' && '),
          });
          const list = res.items
            .map((r) => mapAttachment(baseUrl, r))
            .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
          onData(list);
        },
        (err) => {
          onError?.(err instanceof Error ? err.message : 'Unable to load attachments from PocketBase.');
        },
      );
    },

    async createOrg(adminUid, input) {
      const slug = toSlug(input.name);
      const id = sanitizeId(`${slug}-${Math.random().toString(36).slice(2, 6)}`);
      const rec = await pb.collection('orgs').create({
        slug: id,
        name: input.name.trim().slice(0, FIELD_LIMITS.orgName),
        primaryDomain: (input.primaryDomain || '').trim().slice(0, FIELD_LIMITS.domain),
        defaultProjectId: '',
        createdBy: adminUid,
      });
      orgRecordIds.set(id, rec.id);
      return id;
    },

    async createProject(adminUid, input) {
      const slug = toSlug(input.name, 48);
      const id = sanitizeId(`${slug}-${Math.random().toString(36).slice(2, 6)}`);
      const cleanKey =
        input.key.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, FIELD_LIMITS.projectKey) || 'PRJ';
      const cleanOrgIds = Array.from(
        new Set(input.orgIds.map((o) => sanitizeId(o)).filter(Boolean)),
      ).slice(0, 25);
      const primaryOrgId = cleanOrgIds.length === 1 ? cleanOrgIds[0] : 'shared';
      const rec = await pb.collection('projects').create({
        projectKeyId: id,
        name: input.name.trim().slice(0, FIELD_LIMITS.projectName),
        key: cleanKey.length < 2 ? `${cleanKey}X` : cleanKey,
        description: input.description.trim().slice(0, FIELD_LIMITS.projectDesc),
        orgId: primaryOrgId,
        sharedOrgIds: cleanOrgIds,
        gitProvider: input.gitProvider,
        gitRepo: input.gitRepo.trim().slice(0, FIELD_LIMITS.gitRepo),
        status: 'active',
        ownerId: adminUid,
        ticketCounter: 0,
      });
      projectRecordIds.set(id, rec.id);
      return id;
    },

    async updateProjectGitBinding(projectId, gitProvider, gitRepo) {
      const rec = await findProjectRecord(projectId);
      if (!rec) throw new Error('Project not found.');
      await pb.collection('projects').update(rec.id, {
        gitProvider,
        gitRepo: gitRepo.trim().slice(0, FIELD_LIMITS.gitRepo),
      });
    },

    async updateProjectSharedOrgs(projectId, orgIds) {
      const rec = await findProjectRecord(projectId);
      if (!rec) throw new Error('Project not found.');
      const cleanOrgIds = Array.from(
        new Set(orgIds.map((o) => sanitizeId(o)).filter(Boolean)),
      ).slice(0, 25);
      const primaryOrgId = cleanOrgIds.length === 1 ? cleanOrgIds[0] : 'shared';
      await pb.collection('projects').update(rec.id, {
        orgId: primaryOrgId,
        sharedOrgIds: cleanOrgIds,
      });
    },

    async deleteProject(projectId) {
      const rec = await findProjectRecord(projectId);
      if (!rec) return;
      await pb.collection('projects').delete(rec.id);
      projectRecordIds.delete(projectId);
    },

    async getReporterEmailForAdmin(uid) {
      if (!uid) return '';
      try {
        const user = await pb.collection('users').getOne(uid);
        return typeof user.email === 'string' ? user.email : '';
      } catch {
        return '';
      }
    },

    async assignMembership(adminUid, input) {
      const targetUid = input.uid.trim();
      const payload = {
        uid: targetUid,
        orgId: sanitizeId(input.orgId),
        role: input.role,
        displayName: input.displayName.trim().slice(0, FIELD_LIMITS.displayName) || 'Tier 1 Tech',
        active: input.active,
        assignedBy: adminUid,
      };
      const existingId = membershipRecordIds.get(targetUid);
      if (existingId) {
        await pb.collection('memberships').update(existingId, payload);
        return;
      }
      const list = await pb.collection('memberships').getList(1, 1, {
        filter: `uid = "${escapeFilterValue(targetUid)}"`,
      });
      if (list.items[0]) {
        membershipRecordIds.set(targetUid, list.items[0].id);
        await pb.collection('memberships').update(list.items[0].id, payload);
      } else {
        const rec = await pb.collection('memberships').create(payload);
        membershipRecordIds.set(targetUid, rec.id);
      }
    },

    async revokeMembership(targetUid) {
      const existingId = membershipRecordIds.get(targetUid);
      if (existingId) {
        await pb.collection('memberships').delete(existingId);
        membershipRecordIds.delete(targetUid);
        return;
      }
      const list = await pb.collection('memberships').getList(1, 1, {
        filter: `uid = "${escapeFilterValue(targetUid)}"`,
      });
      if (list.items[0]) {
        await pb.collection('memberships').delete(list.items[0].id);
      }
    },

    async createTicket(params: CreateTicketInput): Promise<CreateTicketResult> {
      const routing = pluginRegistry.evaluateRouting(
        {
          title: params.title,
          description: params.description,
          category: params.category,
          priority: params.priority,
        },
        params.pluginConfigs,
      );

      const routedQueue: TicketQueue = params.isAdmin
        ? params.requestedQueue || routing.queue || 'intake'
        : 'intake';
      const labels = normalizeLabels(routing.labelsToAdd ?? [params.category]);
      const cleanTitle = params.title.trim().slice(0, FIELD_LIMITS.ticketTitle);
      const cleanDescription = params.description.trim().slice(0, FIELD_LIMITS.ticketDesc);
      const cleanOrgId = sanitizeId(params.orgId);
      const cleanReporterName = (params.reporterName || 'Support User').slice(0, FIELD_LIMITS.displayName);
      const gitProvider: GitProvider = params.isAdmin ? params.project.gitProvider : 'none';

      const projRec = await findProjectRecord(params.project.id);
      if (!projRec) {
        throw new Error('Selected project no longer exists.');
      }
      const nextNumber = Number(projRec.ticketCounter || 0) + 1;
      const ticketKey = `${params.project.key}-${100 + nextNumber}`.slice(0, FIELD_LIMITS.ticketKey);

      await pb.collection('projects').update(projRec.id, { ticketCounter: nextNumber });

      const rec = await pb.collection('tickets').create({
        ticketKey,
        title: cleanTitle,
        description: cleanDescription,
        orgId: cleanOrgId,
        projectId: params.project.id,
        reporterUid: params.reporterUid,
        reporterName: cleanReporterName,
        category: params.category,
        priority: params.priority,
        queue: routedQueue,
        status: 'open',
        gitProvider,
        gitIssueNumber: 0,
        gitIssueUrl: '',
        gitSyncState: 'not_synced',
        labels,
        commentCount: 0,
        rejectionReason: '',
        duplicateOfKey: '',
      });

      const ticket = mapTicket(rec);
      return {
        id: ticket.id,
        ticketKey: ticket.ticketKey,
        routedQueue,
        autoPush: Boolean(routing.autoPush),
        ticket,
      };
    },

    async updateTicketOperator(ticketId: string, updates: OperatorTicketUpdates) {
      const clean: Record<string, unknown> = {};
      if (updates.title !== undefined) clean.title = updates.title.trim().slice(0, FIELD_LIMITS.ticketTitle);
      if (updates.description !== undefined) clean.description = updates.description.trim().slice(0, FIELD_LIMITS.ticketDesc);
      if (updates.category !== undefined) clean.category = updates.category;
      if (updates.priority !== undefined) clean.priority = updates.priority;
      if (updates.queue !== undefined) clean.queue = updates.queue;
      if (updates.status !== undefined) {
        clean.status = updates.status;
        if (updates.status !== 'rejected') {
          if (updates.rejectionReason === undefined) clean.rejectionReason = '';
          if (updates.duplicateOfKey === undefined) clean.duplicateOfKey = '';
        }
      }
      if (updates.gitProvider !== undefined) clean.gitProvider = updates.gitProvider;
      if (updates.gitIssueNumber !== undefined) clean.gitIssueNumber = Math.max(0, Number(updates.gitIssueNumber) || 0);
      if (updates.gitIssueUrl !== undefined) clean.gitIssueUrl = updates.gitIssueUrl.slice(0, 300);
      if (updates.gitSyncState !== undefined) clean.gitSyncState = updates.gitSyncState;
      if (updates.labels !== undefined) clean.labels = normalizeLabels(updates.labels);
      if (updates.rejectionReason !== undefined) {
        clean.rejectionReason = updates.rejectionReason.trim().slice(0, FIELD_LIMITS.rejectionReason);
      }
      if (updates.duplicateOfKey !== undefined) {
        clean.duplicateOfKey = updates.duplicateOfKey
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, FIELD_LIMITS.duplicateOfKey);
      }

      await pb.collection('tickets').update(ticketId, clean);
    },

    async updateTicketTier1(ticketId: string, updates: { description?: string; priority?: TicketPriority }) {
      const clean: Record<string, unknown> = {};
      if (updates.description !== undefined) clean.description = updates.description.trim().slice(0, FIELD_LIMITS.ticketDesc);
      if (updates.priority !== undefined) clean.priority = updates.priority;
      await pb.collection('tickets').update(ticketId, clean);
    },

    async deleteTicket(ticketId: string) {
      await pb.collection('tickets').delete(ticketId);
    },

    async addTicketComment(params) {
      await pb.collection('comments').create({
        ticketId: params.ticket.id,
        orgId: params.ticket.orgId,
        authorUid: params.authorUid,
        authorName: (params.authorName || 'User').slice(0, FIELD_LIMITS.displayName),
        authorRole: params.authorRole,
        body: params.body.trim().slice(0, FIELD_LIMITS.commentBody),
        source: params.source,
        visibility: params.visibility,
      });
      await pb.collection('tickets').update(params.ticket.id, {
        'commentCount+': 1,
      });
    },

    async uploadTicketAttachment(params) {
      const check = validateAttachmentFile(params.file);
      if (!check.ok) {
        throw new Error(check.error);
      }
      const cleanName = sanitizeAttachmentFilename(params.file.name, FIELD_LIMITS.attachmentName);
      const cleanUploaderName = (params.uploadedByName || 'User').slice(0, FIELD_LIMITS.displayName);
      const form = new FormData();
      form.append('ticketId', params.ticket.id);
      form.append('orgId', params.ticket.orgId);
      form.append('name', cleanName);
      form.append('contentType', params.file.type);
      form.append('size', String(params.file.size));
      form.append('uploadedBy', params.uploadedBy);
      form.append('uploadedByName', cleanUploaderName);
      form.append('file', params.file, cleanName);

      const rec = await pb.collection('attachments').create(form);
      return mapAttachment(baseUrl, rec);
    },

    async deleteTicketAttachment(attachment) {
      await pb.collection('attachments').delete(attachment.id);
    },

    async savePluginConfig(adminUid, config) {
      const payload = {
        pluginId: config.id,
        enabled: Boolean(config.enabled),
        defaultRepo: (config.defaultRepo || '').trim().slice(0, FIELD_LIMITS.gitRepo),
        labelPrefix: (config.labelPrefix || '').trim().slice(0, FIELD_LIMITS.labelMax),
        autoPushUrgent: Boolean(config.autoPushUrgent),
        autoRouteUrgentToFixQueue: Boolean(config.autoRouteUrgentToFixQueue),
        webhookUrl: (config.webhookUrl || '').trim().slice(0, FIELD_LIMITS.webhookUrl),
        notifyOnCreate: Boolean(config.notifyOnCreate),
        notifyOnStatusChange: Boolean(config.notifyOnStatusChange),
        updatedBy: adminUid,
      };
      const existingId = pluginRecordIds.get(config.id);
      if (existingId) {
        await pb.collection('plugins').update(existingId, payload);
        return;
      }
      const list = await pb.collection('plugins').getList(1, 1, {
        filter: `pluginId = "${escapeFilterValue(config.id)}"`,
      });
      if (list.items[0]) {
        pluginRecordIds.set(config.id, list.items[0].id);
        await pb.collection('plugins').update(list.items[0].id, payload);
      } else {
        const rec = await pb.collection('plugins').create(payload);
        pluginRecordIds.set(config.id, rec.id);
      }
    },

    async seedStarterWorkspace(adminUid, adminName) {
      const existingOrgs = await pb.collection('orgs').getList(1, 1);
      if (existingOrgs.totalItems > 0) {
        return false;
      }

      await pb.collection('orgs').create({
        slug: 'acme-logistics',
        name: 'Acme Logistics',
        primaryDomain: 'acmelogistics.example',
        defaultProjectId: 'fleet-portal',
        createdBy: adminUid,
      });
      await pb.collection('orgs').create({
        slug: 'northstar-health',
        name: 'Northstar Health',
        primaryDomain: 'northstarhealth.example',
        defaultProjectId: 'intake-api',
        createdBy: adminUid,
      });

      await pb.collection('projects').create({
        projectKeyId: 'fleet-portal',
        name: 'Fleet Dispatch Portal',
        key: 'FLT',
        description: 'Driver dispatch, route alerts, and shipment tracking web app.',
        orgId: 'acme-logistics',
        sharedOrgIds: ['acme-logistics'],
        gitProvider: 'github',
        gitRepo: '',
        status: 'active',
        ownerId: adminUid,
        ticketCounter: 2,
      });
      await pb.collection('projects').create({
        projectKeyId: 'intake-api',
        name: 'Patient Intake API',
        key: 'NSH',
        description: 'Clinic kiosk integration, form sync, and appointment webhooks.',
        orgId: 'northstar-health',
        sharedOrgIds: ['northstar-health'],
        gitProvider: 'github',
        gitRepo: '',
        status: 'active',
        ownerId: adminUid,
        ticketCounter: 2,
      });

      const starterTickets = [
        {
          ticketKey: 'FLT-101',
          title: 'Export CSV button times out on manifests over 5,000 rows',
          description: 'Tier 1 agents reported a 504 timeout when exporting monthly freight manifests from the dispatch view.',
          orgId: 'acme-logistics',
          projectId: 'fleet-portal',
          category: 'bug',
          priority: 'high',
          queue: 'fix-queue',
          status: 'in_progress',
          gitProvider: 'github',
          labels: ['bug', 'reporting'],
        },
        {
          ticketKey: 'FLT-102',
          title: 'Allow regional dispatchers to filter alerts by hub code',
          description: 'Requested enhancement from Acme Tier 1 lead to reduce noise during shift handoffs.',
          orgId: 'acme-logistics',
          projectId: 'fleet-portal',
          category: 'feature',
          priority: 'medium',
          queue: 'backlog',
          status: 'triaged',
          gitProvider: 'none',
          labels: ['feature'],
        },
        {
          ticketKey: 'NSH-101',
          title: 'Kiosk SSO session drops after tablet wakes from sleep',
          description: 'Front-desk clinic tablets require a manual reload when returning from idle mode.',
          orgId: 'northstar-health',
          projectId: 'intake-api',
          category: 'incident',
          priority: 'urgent',
          queue: 'fix-queue',
          status: 'open',
          gitProvider: 'github',
          labels: ['incident', 'auth'],
        },
        {
          ticketKey: 'NSH-102',
          title: 'Clarify retry window for failed appointment SMS webhooks',
          description: 'Client support wants confirmation of exponential backoff timing before escalating carrier tickets.',
          orgId: 'northstar-health',
          projectId: 'intake-api',
          category: 'question',
          priority: 'low',
          queue: 'intake',
          status: 'open',
          gitProvider: 'none',
          labels: ['question'],
        },
      ];

      for (const t of starterTickets) {
        await pb.collection('tickets').create({
          ...t,
          reporterUid: adminUid,
          reporterName: adminName,
          gitIssueNumber: 0,
          gitIssueUrl: '',
          gitSyncState: 'not_synced',
          commentCount: 0,
          rejectionReason: '',
          duplicateOfKey: '',
        });
      }

      await pb.collection('plugins').create({
        pluginId: 'auto-router',
        enabled: true,
        defaultRepo: '',
        labelPrefix: '',
        autoPushUrgent: false,
        autoRouteUrgentToFixQueue: true,
        webhookUrl: '',
        notifyOnCreate: false,
        notifyOnStatusChange: false,
        updatedBy: adminUid,
      });

      return true;
    },
  };
}
