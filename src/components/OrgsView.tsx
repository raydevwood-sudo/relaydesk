import { useState, type FormEvent } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import {
  assignMembership,
  createOrg,
  createProject,
  deleteProject,
  getProjectOrgIds,
  projectBelongsToOrg,
  revokeMembership,
  updateProjectGitBinding,
  updateProjectSharedOrgs,
} from '../lib/dataService';
import type { ClientOrg, GitProvider, Membership, Project } from '../lib/types';

interface OrgsViewProps {
  adminUid: string;
  orgs: ClientOrg[];
  projects: Project[];
  memberships: Membership[];
  onPreviewOrg: (orgId: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function OrgsView({
  adminUid,
  orgs,
  projects,
  memberships,
  onPreviewOrg,
  onNotify,
}: OrgsViewProps) {
  const [orgName, setOrgName] = useState('');
  const [orgDomain, setOrgDomain] = useState('');
  const [projName, setProjName] = useState('');
  const [projKey, setProjKey] = useState('');
  const [projOrgIds, setProjOrgIds] = useState<string[]>(orgs.map((o) => o.id));
  const [projProvider, setProjProvider] = useState<GitProvider>('github');
  const [projRepo, setProjRepo] = useState('');
  const [projDesc, setProjDesc] = useState('');

  const [memberUid, setMemberUid] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberOrgId, setMemberOrgId] = useState(orgs[0]?.id || '');
  const [memberRole, setMemberRole] = useState<'tier1' | 'lead'>('tier1');

  const [busy, setBusy] = useState(false);

  const handleCreateOrg = async (e: FormEvent) => {
    e.preventDefault();
    if (orgName.trim().length < 2) return;
    setBusy(true);
    try {
      const id = await createOrg(adminUid, { name: orgName, primaryDomain: orgDomain });
      setOrgName('');
      setOrgDomain('');
      setProjOrgIds((prev) => (prev.length === 0 ? [id] : prev));
      if (!memberOrgId) setMemberOrgId(id);
      onNotify(`Created organization ${orgName.trim()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create org.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleNewProjOrg = (orgId: string) => {
    setProjOrgIds((prev) =>
      prev.includes(orgId) ? prev.filter((x) => x !== orgId) : [...prev, orgId],
    );
  };

  const toggleExistingProjOrg = async (project: Project, orgId: string) => {
    const current = getProjectOrgIds(project);
    const next = current.includes(orgId)
      ? current.filter((x) => x !== orgId)
      : [...current, orgId];
    if (next.length === 0) {
      onNotify('Keep at least one client org assigned to a project.', 'error');
      return;
    }
    try {
      await updateProjectSharedOrgs(project.id, next);
      onNotify(`Updated assigned orgs for ${project.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update org access.', 'error');
    }
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const targetOrgs = projOrgIds.length > 0 ? projOrgIds : orgs[0] ? [orgs[0].id] : [];
    if (targetOrgs.length === 0 || projName.trim().length < 2) return;
    setBusy(true);
    try {
      await createProject(adminUid, {
        name: projName,
        key: projKey || projName.slice(0, 3),
        description: projDesc,
        orgIds: targetOrgs,
        gitProvider: projProvider,
        gitRepo: projRepo,
      });
      setProjName('');
      setProjKey('');
      setProjRepo('');
      setProjDesc('');
      onNotify(`Added shared project ${projName.trim()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create project.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignMember = async (e: FormEvent) => {
    e.preventDefault();
    const targetOrg = memberOrgId || orgs[0]?.id;
    if (!targetOrg || !memberUid.trim()) return;
    setBusy(true);
    try {
      await assignMembership(adminUid, {
        uid: memberUid.trim(),
        orgId: targetOrg,
        displayName: memberName.trim() || 'Tier 1 Technician',
        role: memberRole,
        active: true,
      });
      setMemberUid('');
      setMemberName('');
      onNotify('Assigned Tier 1 access cleanly.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to assign user.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRepoBlur = async (p: Project, value: string) => {
    if (value.trim() === p.gitRepo) return;
    try {
      await updateProjectGitBinding(p.id, p.gitProvider === 'none' ? 'github' : p.gitProvider, value.trim());
      onNotify(`Updated Git binding for ${p.key}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update repository.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      {/* Client Organizations */}
      <section className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Client organizations ({orgs.length})</h2>
          </div>
          {orgs.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">No client organizations yet. Add your first client org on the right.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {orgs.map((o) => {
                const orgProjects = projects.filter((p) => projectBelongsToOrg(p, o.id)).length;
                const orgMembers = memberships.filter((m) => m.orgId === o.id && m.active).length;
                return (
                  <li key={o.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{o.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        <span className="font-mono">{o.id}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {orgProjects} projects
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {orgMembers} Tier 1 techs
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPreviewOrg(o.id)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View portal</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form onSubmit={handleCreateOrg} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
          <h3 className="text-sm font-semibold text-slate-900">Add client org</h3>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Organization name</label>
            <input
              type="text"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Acme Logistics"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Primary domain (optional)</label>
            <input
              type="text"
              value={orgDomain}
              onChange={(e) => setOrgDomain(e.target.value)}
              placeholder="acme.example"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create org</span>
          </button>
        </form>
      </section>

      {/* Projects & Git Repo Bindings */}
      <section className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Projects & Git repositories ({projects.length})</h2>
          </div>
          {projects.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">Create a project to route client tickets and link Git issues.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Project</th>
                  <th className="py-2.5 px-4">Shared with orgs</th>
                  <th className="py-2.5 px-4">Git repo (owner/repo)</th>
                  <th className="py-2.5 px-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {projects.map((p) => {
                  const assignedIds = getProjectOrgIds(p);
                  return (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        <span className="font-mono text-slate-500 mr-1.5">{p.key}</span>
                        {p.name}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {orgs.map((o) => (
                            <label key={o.id} className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer whitespace-nowrap">
                              <input
                                type="checkbox"
                                checked={assignedIds.includes(o.id)}
                                onChange={() => void toggleExistingProjOrg(p, o.id)}
                                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <span>{o.name}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          defaultValue={p.gitRepo}
                          placeholder="owner/repo"
                          onBlur={(e) => void handleRepoBlur(p, e.target.value)}
                          className="w-full min-w-[170px] px-2.5 py-1 font-mono text-xs bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-blue-600"
                        />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => void deleteProject(p.id).then(() => onNotify(`Removed project ${p.name}.`))}
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <form onSubmit={handleCreateProject} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
          <h3 className="text-sm font-semibold text-slate-900">Add project</h3>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Assign client orgs</label>
            <div className="space-y-1.5 max-h-28 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50">
              {orgs.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={projOrgIds.includes(o.id)}
                    onChange={() => toggleNewProjOrg(o.id)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>{o.name}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">One shared project keeps a single sequential ticket counter across all assigned orgs.</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
              <input
                type="text"
                required
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="Billing API"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Key</label>
              <input
                type="text"
                value={projKey}
                onChange={(e) => setProjKey(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="BIL"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Git host</label>
              <select
                value={projProvider}
                onChange={(e) => setProjProvider(e.target.value as GitProvider)}
                className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="github">GitHub</option>
                <option value="gitlab">GitLab</option>
                <option value="none">None</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Repository</label>
              <input
                type="text"
                value={projRepo}
                onChange={(e) => setProjRepo(e.target.value)}
                placeholder="org/repo"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Short description</label>
            <input
              type="text"
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Core invoicing and webhook service"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={busy || orgs.length === 0}
            className="w-full py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            Create project
          </button>
        </form>
      </section>

      {/* Tier 1 Technician Assignments */}
      <section className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Tier 1 technician access ({memberships.length})</h2>
          </div>
          {memberships.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">
              No Tier 1 accounts assigned yet. When a client technician signs in with Google, they receive a User ID to share with you—add it on the right to grant isolated access to their org only.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {memberships.map((m) => {
                const org = orgs.find((o) => o.id === m.orgId);
                return (
                  <li key={m.uid} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{m.displayName}</p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {org?.name || m.orgId} · {m.role} · <span className="font-mono">{m.uid}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void revokeMembership(m.uid).then(() => onNotify('Revoked access immediately.'))}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 cursor-pointer"
                      aria-label={`Revoke ${m.displayName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form onSubmit={handleAssignMember} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
          <h3 className="text-sm font-semibold text-slate-900">Assign Tier 1 tech</h3>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Google User ID (UID)</label>
            <input
              type="text"
              required
              value={memberUid}
              onChange={(e) => setMemberUid(e.target.value)}
              placeholder="Paste user UID"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Display name</label>
            <input
              type="text"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="Jordan Patel"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Organization</label>
              <select
                value={memberOrgId || orgs[0]?.id || ''}
                onChange={(e) => setMemberOrgId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as 'tier1' | 'lead')}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="tier1">Tier 1 Tech</option>
                <option value="lead">Org Lead</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy || orgs.length === 0}
            className="w-full py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            Grant org access
          </button>
        </form>
      </section>
    </div>
  );
}
