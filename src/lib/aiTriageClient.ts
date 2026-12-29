import { auth } from './firebase';
import { buildTriageCandidates, type TicketCheckResult } from './ticketTriage';
import type { Ticket, TicketCategory } from './types';

export async function runTicketTriageCheck(params: {
  title: string;
  description: string;
  category: TicketCategory;
  existingTickets: Ticket[];
  orgId?: string;
  projectId?: string;
  excludeTicketId?: string;
}): Promise<TicketCheckResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required to run duplicate and scope check.');
  }
  const token = await user.getIdToken();
  const candidates = buildTriageCandidates(params.existingTickets, {
    orgId: params.orgId,
    projectId: params.projectId,
    excludeTicketId: params.excludeTicketId,
    limit: 35,
  });

  const resp = await fetch('/api/ai/ticket-check', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      title: params.title,
      description: params.description,
      category: params.category,
      candidates,
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as { error?: string } & Partial<TicketCheckResult>;
  if (!resp.ok) {
    throw new Error(data.error || `Unable to check ticket (${resp.status}).`);
  }
  return {
    similarTickets: Array.isArray(data.similarTickets) ? data.similarTickets : [],
    multipleIssuesDetected: Boolean(data.multipleIssuesDetected),
    distinctIssues: Array.isArray(data.distinctIssues) ? data.distinctIssues : [],
    suggestion: typeof data.suggestion === 'string' ? data.suggestion : '',
  };
}
