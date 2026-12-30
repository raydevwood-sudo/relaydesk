import { resolveBackendConfig } from './config';
import { createFirebaseBackend } from './firebaseAdapter';
import { createPocketBaseBackend } from './pocketbaseAdapter';
import type { RelayBackend } from './types';

const resolved = resolveBackendConfig({
  runtime: typeof window !== 'undefined' ? window.__RELAYDESK_BACKEND__ : undefined,
  env: {
    provider: import.meta.env.VITE_BACKEND_PROVIDER,
    pocketbaseUrl: import.meta.env.VITE_POCKETBASE_URL,
    operatorEmail: import.meta.env.VITE_OPERATOR_EMAIL,
  },
});

let instance: RelayBackend | null = null;

export const BACKEND_PROVIDER = resolved.provider;
export const OPERATOR_EMAIL = resolved.operatorEmail;

export function getBackend(): RelayBackend {
  if (!instance) {
    instance =
      resolved.provider === 'pocketbase'
        ? createPocketBaseBackend(resolved.pocketbaseUrl, resolved.operatorEmail)
        : createFirebaseBackend(resolved.operatorEmail);
  }
  return instance;
}

export type { AppUser, CreateTicketInput, CreateTicketResult, OperatorTicketUpdates, RelayBackend } from './types';
export type { BackendProvider } from './config';
