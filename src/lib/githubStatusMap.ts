export type MappedGitHubStatus =
  | 'open'
  | 'triaged'
  | 'in_progress'
  | 'in_review'
  | 'resolved'
  | 'closed';

export interface GitHubStatusInput {
  action?: string;
  state?: string;
  stateReason?: string | null;
  labels?: string[];
  projectStatuses?: string[];
}

export interface GitHubStatusMappingResult {
  status: MappedGitHubStatus;
  source: 'github_state' | 'project_status' | 'label' | 'default';
  matchedValue?: string;
}

const REPO_SEGMENT = /^[a-zA-Z0-9._-]+$/;

/**
 * Validates and normalizes a GitHub "owner/repo" slug (stripping trailing ".git").
 * Returns null if the input is malformed or contains path traversal segments.
 */
export function normalizeGitHubRepo(raw: string): string | null {
  const cleaned = raw.trim().replace(/\.git$/i, '');
  const parts = cleaned.split('/');
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!owner || !repo) return null;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return null;
  if (!REPO_SEGMENT.test(owner) || !REPO_SEGMENT.test(repo)) return null;
  return `${owner}/${repo}`;
}

/**
 * Extracts a normalized "owner/repo" from a github.com issue URL.
 */
export function extractGitHubRepoFromUrl(issueUrl?: string): string | null {
  if (!issueUrl) return null;
  try {
    const parsed = new URL(issueUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'github.com') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    return normalizeGitHubRepo(`${segments[0]}/${segments[1]}`);
  } catch {
    return null;
  }
}

function mapProjectStatusName(raw: string): MappedGitHubStatus | null {
  const norm = raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!norm) return null;

  if (/\b(closed|cancelled|canceled|wontfix|won't fix|duplicate)\b/.test(norm)) {
    return 'closed';
  }
  if (/\b(done|complete|completed|resolved|fixed|shipped|released)\b/.test(norm)) {
    return 'resolved';
  }
  if (/\b(in review|review|qa|testing|verify|verification|code review|pr review)\b/.test(norm)) {
    return 'in_review';
  }
  if (/\b(in progress|progress|doing|active|working|fixing|started|wip|development|in dev)\b/.test(norm)) {
    return 'in_progress';
  }
  if (/\b(triage|triaged|todo|to do|ready|backlog|queued|planned|upcoming)\b/.test(norm)) {
    return 'triaged';
  }
  return null;
}

const IGNORED_LABEL_PREFIXES = ['priority:', 'type:', 'org:'];

function mapLabelName(raw: string): MappedGitHubStatus | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'relaydesk') return null;
  if (IGNORED_LABEL_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return null;
  }

  const norm = trimmed.replace(/[:/_-]+/g, ' ').replace(/\s+/g, ' ');
  if (/\b(in review|review|qa|testing|pull request)\b/.test(norm) || norm === 'pr') {
    return 'in_review';
  }
  if (/\b(in progress|progress|fixing|doing|working|wip)\b/.test(norm)) {
    return 'in_progress';
  }
  if (/\b(resolved|fixed|done|shipped)\b/.test(norm)) {
    return 'resolved';
  }
  if (/\b(triaged|triage|ready|queued)\b/.test(norm)) {
    return 'triaged';
  }
  return null;
}

const STATUS_PRECEDENCE: Record<MappedGitHubStatus, number> = {
  open: 0,
  triaged: 1,
  in_progress: 2,
  in_review: 3,
  resolved: 4,
  closed: 5,
};

/**
 * Maps GitHub issue state, GitHub Projects v2 Status field values, and issue labels
 * into a RelayDesk ticket status.
 *
 * Priority order:
 * 1. Closed issue state -> 'closed'
 * 2. GitHub Projects v2 Status field (e.g. "In Progress", "In Review", "Done")
 * 3. Issue labels (ignoring RelayDesk metadata labels like priority:* / type:* / org:*)
 * 4. Fallback -> 'open'
 */
export function mapGitHubToTicketStatus(input: GitHubStatusInput): GitHubStatusMappingResult {
  const state = (input.state || '').trim().toLowerCase();
  const action = (input.action || '').trim().toLowerCase();

  if (state === 'closed' || action === 'closed') {
    return { status: 'closed', source: 'github_state', matchedValue: 'closed' };
  }

  let bestProject: GitHubStatusMappingResult | null = null;
  for (const rawStatus of input.projectStatuses ?? []) {
    const mapped = mapProjectStatusName(rawStatus);
    if (!mapped) continue;
    if (
      !bestProject ||
      STATUS_PRECEDENCE[mapped] > STATUS_PRECEDENCE[bestProject.status]
    ) {
      bestProject = {
        status: mapped,
        source: 'project_status',
        matchedValue: rawStatus.trim(),
      };
    }
  }
  if (bestProject) return bestProject;

  let bestLabel: GitHubStatusMappingResult | null = null;
  for (const rawLabel of input.labels ?? []) {
    const mapped = mapLabelName(rawLabel);
    if (!mapped) continue;
    if (
      !bestLabel ||
      STATUS_PRECEDENCE[mapped] > STATUS_PRECEDENCE[bestLabel.status]
    ) {
      bestLabel = {
        status: mapped,
        source: 'label',
        matchedValue: rawLabel.trim(),
      };
    }
  }
  if (bestLabel) return bestLabel;

  return { status: 'open', source: 'default' };
}

export interface GitHubProjectItemNode {
  project?: { title?: string | null } | null;
  fieldValueByName?: { name?: string | null } | null;
  fieldValues?: {
    nodes?: Array<{
      name?: string | null;
      field?: { name?: string | null } | null;
    } | null> | null;
  } | null;
}

/**
 * Extracts Status single-select values from GitHub GraphQL projectItems nodes.
 */
export function extractProjectStatusesFromGraphQL(nodes: Array<GitHubProjectItemNode | null> | undefined): string[] {
  if (!Array.isArray(nodes)) return [];
  const statuses: string[] = [];
  for (const node of nodes) {
    if (!node) continue;
    const direct = node.fieldValueByName?.name?.trim();
    if (direct) {
      statuses.push(direct);
      continue;
    }
    const fieldNodes = node.fieldValues?.nodes ?? [];
    for (const fv of fieldNodes) {
      const fieldName = fv?.field?.name?.trim().toLowerCase() || '';
      const valName = fv?.name?.trim();
      if (valName && /\b(status|stage|state|column|workflow)\b/.test(fieldName)) {
        statuses.push(valName);
        break;
      }
    }
  }
  return statuses;
}
