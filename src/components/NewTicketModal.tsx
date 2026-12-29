import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Sparkles, X } from 'lucide-react';
import type {
  ClientOrg,
  PluginConfig,
  Project,
  Ticket,
  TicketCategory,
  TicketPriority,
  TicketQueue,
} from '../lib/types';
import { createTicket, uploadTicketAttachment } from '../lib/dataService';
import { runTicketTriageCheck } from '../lib/aiTriageClient';
import { isAiTriageEnabled, type TicketCheckResult } from '../lib/ticketTriage';
import { FIELD_LIMITS } from '../lib/validation';
import { isSubmitChord, shouldHandleEscape } from '../lib/keyboard';
import { AttachmentPicker } from './AttachmentPicker';

interface NewTicketModalProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  orgs: ClientOrg[];
  defaultProjectId?: string;
  defaultOrgId?: string;
  reporterUid: string;
  reporterName: string;
  isAdmin: boolean;
  pluginConfigs: Record<string, PluginConfig>;
  existingTickets: Ticket[];
  onOpenExistingTicket: (ticketId: string) => void;
  onCreated: (message: string, ticket: Ticket) => void;
}

export function NewTicketModal({
  open,
  onClose,
  projects,
  orgs,
  defaultProjectId,
  defaultOrgId,
  reporterUid,
  reporterName,
  isAdmin,
  pluginConfigs,
  existingTickets,
  onOpenExistingTicket,
  onCreated,
}: NewTicketModalProps) {
  const initialProject = projects.find((p) => p.id === defaultProjectId) || projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id || '');
  const [selectedOrgId, setSelectedOrgId] = useState(defaultOrgId || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TicketCategory>('bug');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [queue, setQueue] = useState<TicketQueue>('intake');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<TicketCheckResult | null>(null);
  const [checkError, setCheckError] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldHandleEscape(e)) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedProject = projects.find((p) => p.id === projectId) || projects[0];
  const allowedProjectOrgIds = selectedProject
    ? Array.from(
        new Set([
          ...(selectedProject.sharedOrgIds || []),
          ...(selectedProject.orgId && selectedProject.orgId !== 'shared' ? [selectedProject.orgId] : []),
        ]),
      )
    : [];
  const orgOptions =
    allowedProjectOrgIds.length > 0
      ? orgs.filter((o) => allowedProjectOrgIds.includes(o.id))
      : orgs;
  const effectiveOrgId = isAdmin
    ? (orgOptions.some((o) => o.id === selectedOrgId) ? selectedOrgId : orgOptions[0]?.id || defaultOrgId || '')
    : defaultOrgId || '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedProject) {
      setError('Create a project first before submitting a request.');
      return;
    }
    if (!effectiveOrgId) {
      setError('Select a client organization for this ticket.');
      return;
    }
    if (title.trim().length < 3) {
      setError('Enter a concise title (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createTicket({
        project: selectedProject,
        orgId: effectiveOrgId,
        reporterUid,
        reporterName,
        isAdmin,
        title,
        description,
        category,
        priority,
        requestedQueue: isAdmin ? queue : undefined,
        pluginConfigs,
      });
      let message = `Created ${result.ticketKey} in ${result.routedQueue}.`;
      if (stagedFiles.length > 0) {
        let uploaded = 0;
        let firstUploadError = '';
        for (const file of stagedFiles) {
          try {
            await uploadTicketAttachment({
              ticket: result.ticket,
              file,
              uploadedBy: reporterUid,
              uploadedByName: reporterName,
            });
            uploaded += 1;
          } catch (err) {
            firstUploadError =
              firstUploadError || (err instanceof Error ? err.message : 'Attachment upload failed.');
            if (
              firstUploadError.includes('northamerica-northeast2') ||
              firstUploadError.includes('storage.rules')
            ) {
              break;
            }
          }
        }
        if (firstUploadError) {
          message =
            uploaded > 0
              ? `Created ${result.ticketKey}. Uploaded ${uploaded}/${stagedFiles.length} attachments — ${firstUploadError}`
              : `Created ${result.ticketKey}. Attachments not uploaded: ${firstUploadError}`;
        } else {
          message = `Created ${result.ticketKey} in ${result.routedQueue} with ${uploaded} ${uploaded === 1 ? 'attachment' : 'attachments'}.`;
        }
      }
      setTitle('');
      setDescription('');
      setPriority('medium');
      setCategory('bug');
      setQueue('intake');
      setStagedFiles([]);
      setCheckResult(null);
      setCheckError('');
      onCreated(message, result.ticket);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTriageCheck = async () => {
    setCheckError('');
    setCheckResult(null);
    if (title.trim().length < 3) {
      setCheckError('Enter a short summary before checking for duplicates or split issues.');
      return;
    }
    setChecking(true);
    try {
      const result = await runTicketTriageCheck({
        title,
        description,
        category,
        existingTickets,
        orgId: effectiveOrgId || undefined,
        projectId: selectedProject?.id,
      });
      setCheckResult(result);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Unable to check ticket right now.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-lg flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <h2 className="text-base font-semibold text-slate-900">New support request</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (isSubmitChord(e) && !submitting && projects.length > 0) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="p-6 space-y-4 overflow-y-auto"
        >
          {projects.length === 0 ? (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
              No projects are assigned yet. Add a client org and project under Client Orgs first.
            </p>
          ) : (
            <div className={isAdmin && orgOptions.length > 0 ? 'grid grid-cols-2 gap-3' : ''}>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Project / solution</label>
                <select
                  value={selectedProject?.id || ''}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.key})
                    </option>
                  ))}
                </select>
              </div>
              {isAdmin && orgOptions.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Client org</label>
                  <select
                    value={effectiveOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {orgOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Summary</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={FIELD_LIMITS.ticketTitle}
              placeholder="e.g., Export CSV times out on monthly manifests"
              required
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Details & steps to reproduce</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={FIELD_LIMITS.ticketDesc}
              rows={4}
              placeholder="Include affected users, URL, error message, and expected behavior."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
            />
          </div>

          <AttachmentPicker
            files={stagedFiles}
            onChange={setStagedFiles}
            disabled={submitting}
            enablePaste={open}
          />

          <div className={`grid gap-3 ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="bug">Bug</option>
                <option value="incident">Incident</option>
                <option value="feature">Feature</option>
                <option value="question">Question</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            {isAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Initial queue</label>
                <select
                  value={queue}
                  onChange={(e) => setQueue(e.target.value as TicketQueue)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="intake">Intake</option>
                  <option value="fix-queue">Fix Queue</option>
                  <option value="backlog">Backlog</option>
                </select>
              </div>
            )}
          </div>

          {!isAdmin && (
            <p className="text-xs text-slate-500">
              Tip: keep each ticket to one issue or closely related symptoms. Requests enter Intake automatically and update live here.
            </p>
          )}

          {/* Optional non-blocking Gemini duplicate & scope check (gated by ai-triage plugin) */}
          {isAiTriageEnabled(pluginConfigs, isAdmin) && (
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() => void handleTriageCheck()}
                disabled={checking || title.trim().length < 3}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 disabled:text-slate-400 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{checking ? 'Checking similar issues & scope...' : 'Check for duplicates & scope'}</span>
              </button>

            {checkError && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {checkError}
              </p>
            )}

            {checkResult && (
              <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 space-y-2.5">
                {checkResult.similarTickets.length === 0 && !checkResult.multipleIssuesDetected ? (
                  <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>No likely duplicates found, and this looks focused on a single issue.</span>
                  </p>
                ) : (
                  <>
                    {checkResult.suggestion && (
                      <p className="text-xs text-slate-700">{checkResult.suggestion}</p>
                    )}

                    {checkResult.similarTickets.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-900">Similar existing tickets</p>
                        {checkResult.similarTickets.map((match) => (
                          <div
                            key={match.id}
                            className="bg-white border border-slate-200 rounded-md px-3 py-2 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-900 truncate">
                                <span className="font-mono text-slate-600 mr-1.5">{match.ticketKey}</span>
                                {match.title}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">{match.reason}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenExistingTicket(match.id);
                              }}
                              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Open
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {checkResult.multipleIssuesDetected && (
                      <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-xs text-amber-900 space-y-1">
                        <p className="font-medium flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Looks like multiple unrelated issues</span>
                        </p>
                        <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
                          {checkResult.distinctIssues.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                        <p className="text-amber-800 pt-0.5">
                          Splitting these into separate tickets helps resolve each faster, or you can still submit as-is if they share the same root cause.
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || projects.length === 0}
              className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Submitting...' : checkResult?.similarTickets.length ? 'Submit anyway' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
