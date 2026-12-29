import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Kanban,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Puzzle,
  Ticket as TicketIcon,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, OPERATOR_EMAIL, testConnection } from './lib/firebase';
import {
  buildDefaultPluginMap,
  projectBelongsToOrg,
  seedStarterWorkspace,
  syncUserProfile,
} from './lib/dataService';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors';
import { isTypingTarget, shouldHandleEscape } from './lib/keyboard';
import { filterUnconfirmedPending, mergeAndSortTickets } from './lib/ticketList';
import type {
  AppView,
  ClientOrg,
  Membership,
  PluginConfig,
  Project,
  Ticket,
} from './lib/types';
import { ensurePluginsRegistered } from './plugins';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { PendingAccessView } from './components/PendingAccessView';
import { OverviewView } from './components/OverviewView';
import { BoardView, type BoardStatusFilter } from './components/BoardView';
import { OrgsView } from './components/OrgsView';
import { PluginsView } from './components/PluginsView';
import { PortalView } from './components/PortalView';
import { NewTicketModal } from './components/NewTicketModal';
import { TicketDrawer } from './components/TicketDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';

ensurePluginsRegistered();

function Workspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);

  const [view, setView] = useState<AppView>('overview');
  const [previewOrgId, setPreviewOrgId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [boardStatusFilter, setBoardStatusFilter] = useState<BoardStatusFilter>('active');
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [boardVisibleIds, setBoardVisibleIds] = useState<string[] | null>(null);

  const [orgs, setOrgs] = useState<ClientOrg[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [pluginConfigs, setPluginConfigs] = useState<Record<string, PluginConfig>>({});
  const [dataLoading, setDataLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);
  const pendingTicketsRef = useRef<Map<string, Ticket>>(new Map());

  const notify = (msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!mobileNavOpen || newTicketOpen || shortcutsOpen || Boolean(activeTicketId)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldHandleEscape(e)) return;
      e.preventDefault();
      setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, newTicketOpen, shortcutsOpen, activeTicketId]);

  useEffect(() => {
    if (!authReady || !user || roleLoading) return;
    if (!isAdmin && (!membership || !membership.active)) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (shortcutsOpen || newTicketOpen || Boolean(activeTicketId) || mobileNavOpen) return;

      const lower = e.key.toLowerCase();
      if (lower === 'c') {
        e.preventDefault();
        setNewTicketOpen(true);
      } else if (e.key === '/' && isAdmin) {
        e.preventDefault();
        setView('board');
        setSearchFocusTrigger((n) => n + 1);
      } else if (isAdmin) {
        if (e.key === '1') {
          e.preventDefault();
          setView('overview');
          setPreviewOrgId(null);
        } else if (e.key === '2') {
          e.preventDefault();
          setView('board');
          setPreviewOrgId(null);
        } else if (e.key === '3') {
          e.preventDefault();
          setView('orgs');
          setPreviewOrgId(null);
        } else if (e.key === '4') {
          e.preventDefault();
          setView('plugins');
          setPreviewOrgId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    authReady,
    user,
    roleLoading,
    isAdmin,
    membership,
    shortcutsOpen,
    newTicketOpen,
    activeTicketId,
    mobileNavOpen,
  ]);

  // Resolve user role & profile once signed in
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdmin(false);
      setMembership(null);
      setOrgs([]);
      setProjects([]);
      setTickets([]);
      setMemberships([]);
      setPluginConfigs({});
      pendingTicketsRef.current.clear();
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setRoleLoading(true);
    (async () => {
      try {
        await syncUserProfile(user);
        const adminEmailMatch =
          user.emailVerified && user.email?.toLowerCase() === OPERATOR_EMAIL.toLowerCase();
        let adminDocExists = false;
        if (!adminEmailMatch) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            adminDocExists = adminSnap.exists();
          } catch {
            adminDocExists = false;
          }
        }
        const resolvedAdmin = adminEmailMatch || adminDocExists;
        let resolvedMembership: Membership | null = null;
        if (!resolvedAdmin) {
          try {
            const mSnap = await getDoc(doc(db, 'memberships', user.uid));
            if (mSnap.exists()) {
              resolvedMembership = mSnap.data() as Membership;
            }
          } catch (err) {
            handleFirestoreError(err, OperationType.GET, `memberships/${user.uid}`);
          }
        }
        if (!cancelled) {
          setIsAdmin(resolvedAdmin);
          setMembership(resolvedMembership);
          setView(resolvedAdmin ? 'overview' : 'portal');
          setRoleLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setRoleLoading(false);
          notify(err instanceof Error ? err.message : 'Unable to load account.', 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const userOrgId = isAdmin ? null : membership?.active ? membership.orgId : null;

  // Real-time Firestore listeners (strictly gated on auth + role, bounded with limit)
  useEffect(() => {
    if (!authReady || !user || roleLoading) return;
    if (!isAdmin && !userOrgId) {
      pendingTicketsRef.current.clear();
      setDataLoading(false);
      return;
    }

    pendingTicketsRef.current.clear();

    setDataLoading(true);
    const unsubs: Array<() => void> = [];

    const orgsQuery = isAdmin
      ? query(collection(db, 'orgs'), limit(50))
      : query(collection(db, 'orgs'), where('id', '==', userOrgId), limit(5));
    unsubs.push(
      onSnapshot(
        orgsQuery,
        (snap) => {
          setOrgs(snap.docs.map((d) => ({ ...(d.data() as ClientOrg), id: d.id })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'orgs'),
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'projects'), limit(50)),
          (snap) => {
            setProjects(snap.docs.map((d) => ({ ...(d.data() as Project), id: d.id })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'projects'),
        ),
      );
    } else {
      const legacyMap = new Map<string, Project>();
      const sharedMap = new Map<string, Project>();
      const flushProjects = () => {
        const merged = new Map<string, Project>([...legacyMap, ...sharedMap]);
        setProjects(Array.from(merged.values()));
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'projects'), where('orgId', '==', userOrgId), limit(30)),
          (snap) => {
            legacyMap.clear();
            for (const d of snap.docs) legacyMap.set(d.id, { ...(d.data() as Project), id: d.id });
            flushProjects();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'projects'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'projects'), where('sharedOrgIds', 'array-contains', userOrgId), limit(30)),
          (snap) => {
            sharedMap.clear();
            for (const d of snap.docs) sharedMap.set(d.id, { ...(d.data() as Project), id: d.id });
            flushProjects();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'projects'),
        ),
      );
    }

    const ticketsQuery = isAdmin
      ? query(collection(db, 'tickets'), orderBy('updatedAt', 'desc'), limit(150))
      : query(
          collection(db, 'tickets'),
          where('orgId', '==', userOrgId),
          limit(100),
        );
    unsubs.push(
      onSnapshot(
        ticketsQuery,
        (snap) => {
          const snapTickets = snap.docs.map((d) => ({ ...(d.data() as Ticket), id: d.id }));
          const remaining = filterUnconfirmedPending(
            pendingTicketsRef.current.values(),
            snapTickets,
          );
          pendingTicketsRef.current = new Map(remaining.map((t) => [t.id, t]));
          setTickets(mergeAndSortTickets(snapTickets, remaining));
          setDataLoading(false);
        },
        (err) => {
          setDataLoading(false);
          notify('Unable to sync tickets in real time.', 'error');
          handleFirestoreError(err, OperationType.LIST, 'tickets');
        },
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'memberships'), limit(100)),
          (snap) => {
            setMemberships(snap.docs.map((d) => d.data() as Membership));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'memberships'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'plugins'), limit(30)),
          (snap) => {
            const defaults = buildDefaultPluginMap(user.uid);
            for (const d of snap.docs) {
              defaults[d.id] = { ...(d.data() as PluginConfig), id: d.id };
            }
            setPluginConfigs(defaults);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'plugins'),
        ),
      );
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, user?.uid, roleLoading, isAdmin, userOrgId]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === activeTicketId) || null,
    [tickets, activeTicketId],
  );

  const handleSeedWorkspace = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const didSeed = await seedStarterWorkspace(user.uid, user.displayName || 'Operator');
      notify(didSeed ? 'Loaded starter workspace (2 orgs, 2 projects, 4 tickets).' : 'Workspace already initialized.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load starter workspace.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading RelayDesk...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInView />;
  }

  if (!isAdmin && (!membership || !membership.active)) {
    return (
      <PendingAccessView
        uid={user.uid}
        email={user.email || ''}
        displayName={user.displayName || 'Support User'}
      />
    );
  }

  const effectivePortalOrgId = isAdmin ? previewOrgId || orgs[0]?.id || '' : membership?.orgId || '';
  const portalOrg = orgs.find((o) => o.id === effectivePortalOrgId);
  const portalProjects = projects.filter((p) => projectBelongsToOrg(p, effectivePortalOrgId));
  const portalTickets = tickets.filter((t) => t.orgId === effectivePortalOrgId);

  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = isAdmin
    ? [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'board', label: 'Projects & Queue', icon: Kanban },
        { id: 'orgs', label: 'Client Orgs', icon: Building2 },
        { id: 'plugins', label: 'Plugins', icon: Puzzle },
      ]
    : [{ id: 'portal', label: 'My Tickets', icon: TicketIcon }];

  const breadcrumbLabel =
    view === 'overview'
      ? 'Overview'
      : view === 'board'
        ? selectedProjectId === 'all'
          ? 'Projects & Queue'
          : `Projects / ${projects.find((p) => p.id === selectedProjectId)?.name || 'Queue'}`
        : view === 'orgs'
          ? 'Client Orgs'
          : view === 'plugins'
            ? 'Plugins'
            : portalOrg
              ? `Portal / ${portalOrg.name}`
              : 'Support Portal';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 bg-white border-r border-slate-200 flex-col sticky top-0 h-screen">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            RelayDesk
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  if (item.id !== 'portal') setPreviewOrgId(null);
                }}
                className={`w-full px-3 py-2 text-sm font-medium rounded-lg flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 truncate">
              {user.displayName || user.email}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {isAdmin ? 'Solo Operator' : `${portalOrg?.name || 'Client Org'} · Tier 1`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Nav */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="w-60 bg-white border-r border-slate-200 h-full flex flex-col">
            <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-base font-bold text-slate-900">RelayDesk</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-500"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-sm font-medium rounded-lg flex items-center gap-2.5 whitespace-nowrap ${
                      view === item.id ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700"
              >
                Sign out
              </button>
            </div>
          </div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-900 truncate whitespace-nowrap">
              {breadcrumbLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden sm:inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNewTicketOpen(true)}
              className="px-3.5 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New request</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 md:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {view === 'overview' && isAdmin && (
            <OverviewView
              orgs={orgs}
              projects={projects}
              tickets={tickets}
              loading={dataLoading}
              seeding={seeding}
              onSeedWorkspace={() => void handleSeedWorkspace()}
              onSelectProject={(pid) => {
                setSelectedProjectId(pid);
                setBoardStatusFilter('active');
                setView('board');
              }}
              onSelectTicket={(t) => setActiveTicketId(t.id)}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              onGoToBoard={() => {
                setSelectedProjectId('all');
                setBoardStatusFilter('active');
                setView('board');
              }}
              onGoToDuplicates={() => {
                setSelectedProjectId('all');
                setBoardStatusFilter('duplicates');
                setView('board');
              }}
            />
          )}

          {view === 'board' && isAdmin && (
            <BoardView
              orgs={orgs}
              projects={projects}
              tickets={tickets}
              pluginConfigs={pluginConfigs}
              selectedProjectId={selectedProjectId}
              onChangeProjectFilter={setSelectedProjectId}
              statusFilter={boardStatusFilter}
              onChangeStatusFilter={setBoardStatusFilter}
              onSelectTicket={(t) => setActiveTicketId(t.id)}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              isAdmin={isAdmin}
              onNotify={notify}
              focusSearchTrigger={searchFocusTrigger}
              disableShortcuts={shortcutsOpen || newTicketOpen || Boolean(activeTicketId) || mobileNavOpen}
              onVisibleIdsChange={setBoardVisibleIds}
            />
          )}

          {view === 'orgs' && isAdmin && (
            <OrgsView
              adminUid={user.uid}
              orgs={orgs}
              projects={projects}
              memberships={memberships}
              onPreviewOrg={(orgId) => {
                setPreviewOrgId(orgId);
                setView('portal');
              }}
              onNotify={notify}
            />
          )}

          {view === 'plugins' && isAdmin && (
            <PluginsView
              adminUid={user.uid}
              pluginConfigs={pluginConfigs}
              tickets={tickets}
              onNotify={notify}
            />
          )}

          {view === 'portal' && (
            <PortalView
              org={portalOrg}
              projects={portalProjects}
              tickets={portalTickets}
              isOperatorPreview={isAdmin && Boolean(previewOrgId)}
              onExitPreview={() => {
                setPreviewOrgId(null);
                setView('orgs');
              }}
              onSelectTicket={(t) => setActiveTicketId(t.id)}
              onOpenNewTicket={() => setNewTicketOpen(true)}
            />
          )}
        </main>
      </div>

      {/* New Ticket Modal */}
      <NewTicketModal
        open={newTicketOpen}
        onClose={() => setNewTicketOpen(false)}
        projects={view === 'portal' ? portalProjects : projects}
        orgs={orgs}
        defaultProjectId={selectedProjectId !== 'all' ? selectedProjectId : undefined}
        defaultOrgId={view === 'portal' ? effectivePortalOrgId : userOrgId || undefined}
        reporterUid={user.uid}
        reporterName={user.displayName || user.email?.split('@')[0] || 'User'}
        isAdmin={isAdmin}
        pluginConfigs={pluginConfigs}
        existingTickets={view === 'portal' ? portalTickets : tickets}
        onOpenExistingTicket={(id) => setActiveTicketId(id)}
        onCreated={(msg, createdTicket) => {
          pendingTicketsRef.current.set(createdTicket.id, createdTicket);
          setTickets((prev) => mergeAndSortTickets(prev, [createdTicket]));
          notify(msg);
        }}
      />

      {/* Ticket Detail & Real-Time Comments Drawer */}
      <TicketDrawer
        ticket={activeTicket}
        allTickets={isAdmin ? tickets : portalTickets}
        orderedTicketIds={
          view === 'board' && boardVisibleIds
            ? boardVisibleIds
            : (isAdmin ? tickets : portalTickets).map((t) => t.id)
        }
        orgs={orgs}
        project={activeTicket ? projects.find((p) => p.id === activeTicket.projectId) : undefined}
        org={activeTicket ? orgs.find((o) => o.id === activeTicket.orgId) : undefined}
        isAdmin={isAdmin}
        userUid={user.uid}
        userName={user.displayName || user.email?.split('@')[0] || 'User'}
        pluginConfigs={pluginConfigs}
        onSelectTicketById={(id) => setActiveTicketId(id)}
        onClose={() => setActiveTicketId(null)}
        onNotify={notify}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        isAdmin={isAdmin}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[60] max-w-sm px-4 py-2.5 text-xs font-medium rounded-lg border shadow-sm ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-900 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}
