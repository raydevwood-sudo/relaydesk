import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, googleProvider, storage, testConnection as fbTestConnection } from '../firebase';
import {
  buildAttachmentStoragePath,
  mapStorageErrorMessage,
  sanitizeAttachmentFilename,
  validateAttachmentFile,
} from '../attachments';
import {
  formatFirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from '../firestoreErrors';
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

function toAppUser(u: User | null): AppUser | null {
  if (!u) return null;
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
    emailVerified: u.emailVerified,
  };
}

function buildDefaultPluginMap(adminUid: string): Record<string, PluginConfig> {
  const map: Record<string, PluginConfig> = {};
  for (const p of pluginRegistry.getAll()) {
    map[p.id] = { ...p.defaultConfig, updatedBy: adminUid };
  }
  return map;
}

export function createFirebaseBackend(operatorEmail: string): RelayBackend {
  return {
    provider: 'firebase',
    operatorEmail,

    testConnection: () => fbTestConnection(),

    subscribeAuth(cb) {
      return onAuthStateChanged(auth, (u) => cb(toAppUser(u)));
    },

    getCurrentUser() {
      return toAppUser(auth.currentUser);
    },

    async getAuthToken() {
      if (!auth.currentUser) return null;
      return auth.currentUser.getIdToken();
    },

    async signInWithGoogle() {
      await signInWithPopup(auth, googleProvider);
    },

    async signInWithPassword() {
      throw new Error('Password sign-in is only enabled in self-hosted PocketBase mode.');
    },

    async signUpWithPassword() {
      throw new Error('Password sign-up is only enabled in self-hosted PocketBase mode.');
    },

    async signOut() {
      await fbSignOut(auth);
    },

    async syncUserProfile(user) {
      const userRef = doc(db, 'users', user.uid);
      const privateRef = doc(db, 'users', user.uid, 'private', 'info');
      const displayName = (user.displayName || user.email?.split('@')[0] || 'User').slice(
        0,
        FIELD_LIMITS.displayName,
      );
      const email = (user.email || '').slice(0, FIELD_LIMITS.email);
      const photoURL = (user.photoURL || '').slice(0, 500);

      try {
        const existing = await getDoc(userRef);
        if (!existing.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            displayName,
            photoURL,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            displayName,
            photoURL,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }

      if (email) {
        try {
          const existingPriv = await getDoc(privateRef);
          if (!existingPriv.exists()) {
            await setDoc(privateRef, {
              uid: user.uid,
              email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/info`);
        }
      }
    },

    async resolveUserRole(user) {
      const adminEmailMatch =
        user.emailVerified && user.email?.toLowerCase() === operatorEmail.toLowerCase();
      let adminDocExists = false;
      if (!adminEmailMatch) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          adminDocExists = adminSnap.exists();
        } catch {
          adminDocExists = false;
        }
      }
      const isAdmin = adminEmailMatch || adminDocExists;
      let membership: Membership | null = null;
      if (!isAdmin) {
        try {
          const mSnap = await getDoc(doc(db, 'memberships', user.uid));
          if (mSnap.exists()) {
            membership = mSnap.data() as Membership;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `memberships/${user.uid}`);
        }
      }
      return { isAdmin, membership };
    },

    subscribeOrgs({ isAdmin, userOrgId }, onData, onError) {
      const q = isAdmin
        ? query(collection(db, 'orgs'), limit(50))
        : query(collection(db, 'orgs'), where('id', '==', userOrgId), limit(5));
      return onSnapshot(
        q,
        (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as ClientOrg), id: d.id }))),
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'orgs');
        },
      );
    },

    subscribeProjects({ isAdmin, userOrgId }, onData, onError) {
      if (isAdmin) {
        return onSnapshot(
          query(collection(db, 'projects'), limit(50)),
          (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Project), id: d.id }))),
          (err) => {
            onError?.(err);
            handleFirestoreError(err, OperationType.LIST, 'projects');
          },
        );
      }

      const legacyMap = new Map<string, Project>();
      const sharedMap = new Map<string, Project>();
      const flush = () => {
        const merged = new Map<string, Project>([...legacyMap, ...sharedMap]);
        onData(Array.from(merged.values()));
      };
      const u1 = onSnapshot(
        query(collection(db, 'projects'), where('orgId', '==', userOrgId), limit(30)),
        (snap) => {
          legacyMap.clear();
          for (const d of snap.docs) legacyMap.set(d.id, { ...(d.data() as Project), id: d.id });
          flush();
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'projects');
        },
      );
      const u2 = onSnapshot(
        query(collection(db, 'projects'), where('sharedOrgIds', 'array-contains', userOrgId), limit(30)),
        (snap) => {
          sharedMap.clear();
          for (const d of snap.docs) sharedMap.set(d.id, { ...(d.data() as Project), id: d.id });
          flush();
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'projects');
        },
      );
      return () => {
        u1();
        u2();
      };
    },

    subscribeTickets({ isAdmin, userOrgId }, onData, onError) {
      const q = isAdmin
        ? query(collection(db, 'tickets'), orderBy('updatedAt', 'desc'), limit(150))
        : query(collection(db, 'tickets'), where('orgId', '==', userOrgId), limit(100));
      return onSnapshot(
        q,
        (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Ticket), id: d.id }))),
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'tickets');
        },
      );
    },

    subscribeMemberships(onData, onError) {
      return onSnapshot(
        query(collection(db, 'memberships'), limit(100)),
        (snap) => onData(snap.docs.map((d) => d.data() as Membership)),
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'memberships');
        },
      );
    },

    subscribePlugins(adminUid, onData, onError) {
      return onSnapshot(
        query(collection(db, 'plugins'), limit(30)),
        (snap) => {
          const defaults = buildDefaultPluginMap(adminUid);
          for (const d of snap.docs) {
            defaults[d.id] = { ...(d.data() as PluginConfig), id: d.id };
          }
          onData(defaults);
        },
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, 'plugins');
        },
      );
    },

    subscribeComments({ ticketId, orgId, isAdmin }, onData, onError) {
      const path = `tickets/${ticketId}/comments`;
      const base = collection(db, path);
      const q = isAdmin
        ? query(base, orderBy('createdAt', 'asc'), limit(60))
        : query(
            base,
            where('orgId', '==', orgId),
            where('visibility', '==', 'public'),
            orderBy('createdAt', 'asc'),
            limit(60),
          );
      return onSnapshot(
        q,
        (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as TicketComment), id: d.id }))),
        (err) => {
          onError?.(err);
          handleFirestoreError(err, OperationType.LIST, path);
        },
      );
    },

    subscribeAttachments({ ticketId, orgId, isAdmin }, onData, onError) {
      const colRef = collection(db, 'tickets', ticketId, 'attachments');
      const q = isAdmin
        ? query(colRef, limit(50))
        : query(colRef, where('orgId', '==', orgId), limit(50));
      return onSnapshot(
        q,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as TicketAttachment)
            .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
          onData(list);
        },
        (err) => {
          const info = formatFirestoreErrorInfo(
            err,
            OperationType.LIST,
            `tickets/${ticketId}/attachments`,
          );
          console.error('Firestore Error: ', JSON.stringify(info));
          onError?.(
            `Attachments are blocked by Firestore rules on database "${info.databaseId}". Publish the latest firestore.rules to that database.`,
          );
        },
      );
    },

    async createOrg(adminUid, input) {
      const slug = toSlug(input.name);
      const id = sanitizeId(`${slug}-${Math.random().toString(36).slice(2, 6)}`);
      const path = `orgs/${id}`;
      try {
        await setDoc(doc(db, 'orgs', id), {
          id,
          name: input.name.trim().slice(0, FIELD_LIMITS.orgName),
          slug,
          primaryDomain: (input.primaryDomain || '').trim().slice(0, FIELD_LIMITS.domain),
          defaultProjectId: '',
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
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
      const path = `projects/${id}`;
      try {
        await setDoc(doc(db, 'projects', id), {
          id,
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },

    async updateProjectGitBinding(projectId, gitProvider, gitRepo) {
      const path = `projects/${projectId}`;
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          gitProvider,
          gitRepo: gitRepo.trim().slice(0, FIELD_LIMITS.gitRepo),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },

    async updateProjectSharedOrgs(projectId, orgIds) {
      const cleanOrgIds = Array.from(
        new Set(orgIds.map((o) => sanitizeId(o)).filter(Boolean)),
      ).slice(0, 25);
      const primaryOrgId = cleanOrgIds.length === 1 ? cleanOrgIds[0] : 'shared';
      const path = `projects/${projectId}`;
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          orgId: primaryOrgId,
          sharedOrgIds: cleanOrgIds,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },

    async deleteProject(projectId) {
      const path = `projects/${projectId}`;
      try {
        await deleteDoc(doc(db, 'projects', projectId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },

    async getReporterEmailForAdmin(uid) {
      if (!uid) return '';
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
        if (!snap.exists()) return '';
        return String(snap.data()?.email || '');
      } catch {
        return '';
      }
    },

    async assignMembership(adminUid, input) {
      const targetUid = input.uid.trim();
      const path = `memberships/${targetUid}`;
      try {
        const existing = await getDoc(doc(db, 'memberships', targetUid));
        if (!existing.exists()) {
          await setDoc(doc(db, 'memberships', targetUid), {
            uid: targetUid,
            orgId: sanitizeId(input.orgId),
            role: input.role,
            displayName: input.displayName.trim().slice(0, FIELD_LIMITS.displayName) || 'Tier 1 Tech',
            active: input.active,
            assignedBy: adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'memberships', targetUid), {
            orgId: sanitizeId(input.orgId),
            role: input.role,
            displayName: input.displayName.trim().slice(0, FIELD_LIMITS.displayName) || 'Tier 1 Tech',
            active: input.active,
            assignedBy: adminUid,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },

    async revokeMembership(targetUid) {
      const path = `memberships/${targetUid}`;
      try {
        await deleteDoc(doc(db, 'memberships', targetUid));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },

    async createTicket(params: CreateTicketInput): Promise<CreateTicketResult> {
      const id = sanitizeId(
        `tkt-${params.project.key.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      );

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
      const projRef = doc(db, 'projects', params.project.id);
      const ticketRef = doc(db, 'tickets', id);

      const cleanTitle = params.title.trim().slice(0, FIELD_LIMITS.ticketTitle);
      const cleanDescription = params.description.trim().slice(0, FIELD_LIMITS.ticketDesc);
      const cleanOrgId = sanitizeId(params.orgId);
      const cleanReporterName = (params.reporterName || 'Support User').slice(0, FIELD_LIMITS.displayName);
      const gitProvider: GitProvider = params.isAdmin ? params.project.gitProvider : 'none';

      try {
        const ticketKey = await runTransaction(db, async (tx) => {
          const projSnap = await tx.get(projRef);
          if (!projSnap.exists()) {
            throw new Error('Selected project no longer exists.');
          }
          const currentCounter = Number(projSnap.data()?.ticketCounter || 0);
          const nextNumber = currentCounter + 1;
          const computedKey = `${params.project.key}-${100 + nextNumber}`.slice(0, FIELD_LIMITS.ticketKey);

          tx.update(projRef, {
            ticketCounter: nextNumber,
            updatedAt: serverTimestamp(),
          });
          tx.set(ticketRef, {
            id,
            ticketKey: computedKey,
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
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return computedKey;
        });
        const now = Timestamp.now();
        const ticket: Ticket = {
          id,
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
          createdAt: now,
          updatedAt: now,
        };
        return { id, ticketKey, routedQueue, autoPush: Boolean(routing.autoPush), ticket };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tickets/${id}`);
      }
    },

    async updateTicketOperator(ticketId: string, updates: OperatorTicketUpdates) {
      const path = `tickets/${ticketId}`;
      const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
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

      try {
        await updateDoc(doc(db, 'tickets', ticketId), clean);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },

    async updateTicketTier1(ticketId: string, updates: { description?: string; priority?: TicketPriority }) {
      const path = `tickets/${ticketId}`;
      const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.description !== undefined) clean.description = updates.description.trim().slice(0, FIELD_LIMITS.ticketDesc);
      if (updates.priority !== undefined) clean.priority = updates.priority;

      try {
        await updateDoc(doc(db, 'tickets', ticketId), clean);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },

    async deleteTicket(ticketId: string) {
      try {
        await deleteDoc(doc(db, 'tickets', ticketId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tickets/${ticketId}`);
      }
    },

    async addTicketComment(params) {
      const id = sanitizeId(`cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`);
      const batch = writeBatch(db);
      batch.set(doc(db, 'tickets', params.ticket.id, 'comments', id), {
        id,
        ticketId: params.ticket.id,
        orgId: params.ticket.orgId,
        authorUid: params.authorUid,
        authorName: (params.authorName || 'User').slice(0, FIELD_LIMITS.displayName),
        authorRole: params.authorRole,
        body: params.body.trim().slice(0, FIELD_LIMITS.commentBody),
        source: params.source,
        visibility: params.visibility,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'tickets', params.ticket.id), {
        commentCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tickets/${params.ticket.id}/comments/${id}`);
      }
    },

    async uploadTicketAttachment(params) {
      const check = validateAttachmentFile(params.file);
      if (!check.ok) {
        throw new Error(check.error);
      }

      const id = sanitizeId(`att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
      const cleanName = sanitizeAttachmentFilename(params.file.name, FIELD_LIMITS.attachmentName);
      const storagePath = buildAttachmentStoragePath({
        orgId: params.ticket.orgId,
        ticketId: params.ticket.id,
        attachmentId: id,
        fileName: cleanName,
      });
      const storageRef = ref(storage, storagePath);

      let downloadUrl = '';
      try {
        await uploadBytes(storageRef, params.file, {
          contentType: params.file.type,
          customMetadata: {
            uploadedBy: params.uploadedBy,
            orgId: params.ticket.orgId,
            ticketId: params.ticket.id,
          },
        });
        downloadUrl = await getDownloadURL(storageRef);
      } catch (err) {
        throw new Error(mapStorageErrorMessage(err));
      }

      const docPath = `tickets/${params.ticket.id}/attachments/${id}`;
      const cleanUploaderName = (params.uploadedByName || 'User').slice(0, FIELD_LIMITS.displayName);
      try {
        await setDoc(doc(db, 'tickets', params.ticket.id, 'attachments', id), {
          id,
          ticketId: params.ticket.id,
          orgId: params.ticket.orgId,
          name: cleanName,
          contentType: params.file.type,
          size: params.file.size,
          storagePath,
          downloadUrl: downloadUrl.slice(0, FIELD_LIMITS.attachmentUrl),
          uploadedBy: params.uploadedBy,
          uploadedByName: cleanUploaderName,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        await deleteObject(storageRef).catch(() => undefined);
        handleFirestoreError(err, OperationType.CREATE, docPath);
      }

      return {
        id,
        ticketId: params.ticket.id,
        orgId: params.ticket.orgId,
        name: cleanName,
        contentType: params.file.type,
        size: params.file.size,
        storagePath,
        downloadUrl,
        uploadedBy: params.uploadedBy,
        uploadedByName: cleanUploaderName,
        createdAt: Timestamp.now(),
      };
    },

    async deleteTicketAttachment(attachment) {
      const docPath = `tickets/${attachment.ticketId}/attachments/${attachment.id}`;
      try {
        await deleteDoc(doc(db, 'tickets', attachment.ticketId, 'attachments', attachment.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, docPath);
      }
      try {
        await deleteObject(ref(storage, attachment.storagePath));
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code !== 'storage/object-not-found') {
          console.warn('Could not remove attachment object from Storage:', err);
        }
      }
    },

    async savePluginConfig(adminUid, config) {
      const path = `plugins/${config.id}`;
      const payload = {
        id: config.id,
        enabled: Boolean(config.enabled),
        defaultRepo: (config.defaultRepo || '').trim().slice(0, FIELD_LIMITS.gitRepo),
        labelPrefix: (config.labelPrefix || '').trim().slice(0, FIELD_LIMITS.labelMax),
        autoPushUrgent: Boolean(config.autoPushUrgent),
        autoRouteUrgentToFixQueue: Boolean(config.autoRouteUrgentToFixQueue),
        webhookUrl: (config.webhookUrl || '').trim().slice(0, FIELD_LIMITS.webhookUrl),
        notifyOnCreate: Boolean(config.notifyOnCreate),
        notifyOnStatusChange: Boolean(config.notifyOnStatusChange),
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      };

      try {
        const pluginRef = doc(db, 'plugins', config.id);
        const snap = await getDoc(pluginRef);
        if (!snap.exists()) {
          await setDoc(pluginRef, payload);
        } else {
          await updateDoc(pluginRef, {
            enabled: payload.enabled,
            defaultRepo: payload.defaultRepo,
            labelPrefix: payload.labelPrefix,
            autoPushUrgent: payload.autoPushUrgent,
            autoRouteUrgentToFixQueue: payload.autoRouteUrgentToFixQueue,
            webhookUrl: payload.webhookUrl,
            notifyOnCreate: payload.notifyOnCreate,
            notifyOnStatusChange: payload.notifyOnStatusChange,
            updatedBy: payload.updatedBy,
            updatedAt: payload.updatedAt,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },

    async seedStarterWorkspace(adminUid, adminName) {
      const sentinelRef = doc(db, 'meta', 'workspace');
      try {
        const snap = await getDoc(sentinelRef);
        if (snap.exists() && snap.data().seeded) {
          return false;
        }

        const b1 = writeBatch(db);
        b1.set(doc(db, 'orgs', 'acme-logistics'), {
          id: 'acme-logistics',
          name: 'Acme Logistics',
          slug: 'acme-logistics',
          primaryDomain: 'acmelogistics.example',
          defaultProjectId: 'fleet-portal',
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b1.set(doc(db, 'orgs', 'northstar-health'), {
          id: 'northstar-health',
          name: 'Northstar Health',
          slug: 'northstar-health',
          primaryDomain: 'northstarhealth.example',
          defaultProjectId: 'intake-api',
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b1.set(doc(db, 'projects', 'fleet-portal'), {
          id: 'fleet-portal',
          name: 'Fleet Dispatch Portal',
          key: 'FLT',
          description: 'Driver dispatch, route alerts, and shipment tracking web app.',
          orgId: 'acme-logistics',
          gitProvider: 'github',
          gitRepo: '',
          status: 'active',
          ownerId: adminUid,
          ticketCounter: 2,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b1.set(doc(db, 'projects', 'intake-api'), {
          id: 'intake-api',
          name: 'Patient Intake API',
          key: 'NSH',
          description: 'Clinic kiosk integration, form sync, and appointment webhooks.',
          orgId: 'northstar-health',
          gitProvider: 'github',
          gitRepo: '',
          status: 'active',
          ownerId: adminUid,
          ticketCounter: 2,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b1.set(sentinelRef, {
          id: 'workspace',
          seeded: true,
          updatedAt: serverTimestamp(),
        });
        await b1.commit();

        const b2 = writeBatch(db);
        b2.set(doc(db, 'tickets', 'tkt-flt-101'), {
          id: 'tkt-flt-101',
          ticketKey: 'FLT-101',
          title: 'Export CSV button times out on manifests over 5,000 rows',
          description: 'Tier 1 agents reported a 504 timeout when exporting monthly freight manifests from the dispatch view.',
          orgId: 'acme-logistics',
          projectId: 'fleet-portal',
          reporterUid: adminUid,
          reporterName: adminName,
          category: 'bug',
          priority: 'high',
          queue: 'fix-queue',
          status: 'in_progress',
          gitProvider: 'github',
          gitIssueNumber: 0,
          gitIssueUrl: '',
          gitSyncState: 'not_synced',
          labels: ['bug', 'reporting'],
          commentCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b2.set(doc(db, 'tickets', 'tkt-flt-102'), {
          id: 'tkt-flt-102',
          ticketKey: 'FLT-102',
          title: 'Allow regional dispatchers to filter alerts by hub code',
          description: 'Requested enhancement from Acme Tier 1 lead to reduce noise during shift handoffs.',
          orgId: 'acme-logistics',
          projectId: 'fleet-portal',
          reporterUid: adminUid,
          reporterName: adminName,
          category: 'feature',
          priority: 'medium',
          queue: 'backlog',
          status: 'triaged',
          gitProvider: 'none',
          gitIssueNumber: 0,
          gitIssueUrl: '',
          gitSyncState: 'not_synced',
          labels: ['feature'],
          commentCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b2.set(doc(db, 'tickets', 'tkt-nsh-101'), {
          id: 'tkt-nsh-101',
          ticketKey: 'NSH-101',
          title: 'Kiosk SSO session drops after tablet wakes from sleep',
          description: 'Front-desk clinic tablets require a manual reload when returning from idle mode.',
          orgId: 'northstar-health',
          projectId: 'intake-api',
          reporterUid: adminUid,
          reporterName: adminName,
          category: 'incident',
          priority: 'urgent',
          queue: 'fix-queue',
          status: 'open',
          gitProvider: 'github',
          gitIssueNumber: 0,
          gitIssueUrl: '',
          gitSyncState: 'not_synced',
          labels: ['incident', 'auth'],
          commentCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b2.set(doc(db, 'tickets', 'tkt-nsh-102'), {
          id: 'tkt-nsh-102',
          ticketKey: 'NSH-102',
          title: 'Clarify retry window for failed appointment SMS webhooks',
          description: 'Client support wants confirmation of exponential backoff timing before escalating carrier tickets.',
          orgId: 'northstar-health',
          projectId: 'intake-api',
          reporterUid: adminUid,
          reporterName: adminName,
          category: 'question',
          priority: 'low',
          queue: 'intake',
          status: 'open',
          gitProvider: 'none',
          gitIssueNumber: 0,
          gitIssueUrl: '',
          gitSyncState: 'not_synced',
          labels: ['question'],
          commentCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        b2.set(doc(db, 'plugins', 'auto-router'), {
          id: 'auto-router',
          enabled: true,
          defaultRepo: '',
          labelPrefix: '',
          autoPushUrgent: false,
          autoRouteUrgentToFixQueue: true,
          webhookUrl: '',
          notifyOnCreate: false,
          notifyOnStatusChange: false,
          updatedBy: adminUid,
          updatedAt: serverTimestamp(),
        });
        await b2.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'meta/workspace');
      }
    },
  };
}
