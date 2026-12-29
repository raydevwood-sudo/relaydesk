// Mirrors firebase-blueprint.json limits verbatim for client-side defensive validation
export const FIELD_LIMITS = {
  id: 64,
  uid: 128,
  displayName: 80,
  email: 160,
  orgName: 80,
  orgSlug: 64,
  domain: 120,
  projectName: 80,
  projectKey: 10,
  projectDesc: 400,
  gitRepo: 160,
  ticketKey: 24,
  ticketTitle: 140,
  ticketDesc: 4000,
  commentBody: 2000,
  webhookUrl: 300,
  labelMax: 32,
  labelsCountMax: 10,
  rejectionReason: 500,
  duplicateOfKey: 24,
  attachmentName: 180,
  attachmentStoragePath: 360,
  attachmentUrl: 1000,
} as const;

export const PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  slug: /^[a-z0-9-]+$/,
  projectKey: /^[A-Z0-9]+$/,
  repo: /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/,
} as const;

export function toSlug(input: string, maxLen: number = FIELD_LIMITS.orgSlug): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen) || 'item';
}

export function sanitizeId(input: string, maxLen: number = FIELD_LIMITS.id): string {
  return input
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen) || `id-${Date.now()}`;
}

export function safeExternalUrl(raw: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeLabels(labels: string[]): string[] {
  return Array.from(
    new Set(
      labels
        .map((l) => l.trim().toLowerCase().replace(/[^a-z0-9:_-]/g, '-').slice(0, FIELD_LIMITS.labelMax))
        .filter((l) => l.length > 0),
    ),
  ).slice(0, FIELD_LIMITS.labelsCountMax);
}
