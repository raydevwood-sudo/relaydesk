export type BackendProvider = 'firebase' | 'pocketbase';

export interface RuntimeBackendConfig {
  provider?: string;
  pocketbaseUrl?: string;
  operatorEmail?: string;
}

export interface ResolvedBackendConfig {
  provider: BackendProvider;
  pocketbaseUrl: string;
  operatorEmail: string;
}

export const DEFAULT_OPERATOR_EMAIL = 'raydevwood@gmail.com';
export const DEFAULT_POCKETBASE_URL = '/pb';

export function normalizeBackendProvider(raw?: string | null): BackendProvider {
  const value = (raw || '').trim().toLowerCase();
  if (value === 'pocketbase' || value === 'pb') return 'pocketbase';
  return 'firebase';
}

/**
 * Resolves the active backend provider, PocketBase endpoint, and operator email.
 * Precedence: runtime server injection > build-time VITE_* env > safe defaults.
 */
export function resolveBackendConfig(input: {
  runtime?: RuntimeBackendConfig | null;
  env?: RuntimeBackendConfig | null;
}): ResolvedBackendConfig {
  const rawProvider = input.runtime?.provider || input.env?.provider || 'firebase';
  const provider = normalizeBackendProvider(rawProvider);

  const rawPbUrl = (input.runtime?.pocketbaseUrl || input.env?.pocketbaseUrl || DEFAULT_POCKETBASE_URL).trim();
  const pocketbaseUrl = rawPbUrl.replace(/\/+$/, '') || DEFAULT_POCKETBASE_URL;

  const rawOperatorEmail = (
    input.runtime?.operatorEmail ||
    input.env?.operatorEmail ||
    DEFAULT_OPERATOR_EMAIL
  ).trim();
  const operatorEmail = rawOperatorEmail || DEFAULT_OPERATOR_EMAIL;

  return {
    provider,
    pocketbaseUrl,
    operatorEmail,
  };
}
