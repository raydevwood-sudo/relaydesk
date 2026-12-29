export interface RawFirebaseInput {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  databaseId?: string;
  firestoreDatabaseId?: string;
}

export interface NormalizedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export interface ResolvedFirebaseSettings {
  config: NormalizedFirebaseConfig;
  databaseId: string;
  source: 'runtime' | 'env' | 'applet-config';
  warning?: string;
}

function clean(value?: string): string {
  return typeof value === 'string' ? value.trim() : '';
}

function missingRequiredKeys(input?: RawFirebaseInput): string[] {
  const missing: string[] = [];
  if (!clean(input?.apiKey)) missing.push('VITE_FIREBASE_API_KEY');
  if (!clean(input?.authDomain)) missing.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!clean(input?.projectId)) missing.push('VITE_FIREBASE_PROJECT_ID');
  if (!clean(input?.appId)) missing.push('VITE_FIREBASE_APP_ID');
  return missing;
}

function hasAnyCoreKey(input?: RawFirebaseInput): boolean {
  return Boolean(
    clean(input?.apiKey) ||
      clean(input?.authDomain) ||
      clean(input?.projectId) ||
      clean(input?.appId),
  );
}

function normalize(input: RawFirebaseInput): { config: NormalizedFirebaseConfig; databaseId: string } {
  const apiKey = clean(input.apiKey);
  const authDomain = clean(input.authDomain);
  const projectId = clean(input.projectId);
  const storageBucket = clean(input.storageBucket);
  const messagingSenderId = clean(input.messagingSenderId);
  const appId = clean(input.appId);
  const measurementId = clean(input.measurementId);
  const rawDatabaseId = clean(input.databaseId) || clean(input.firestoreDatabaseId);
  const databaseId = rawDatabaseId || '(default)';

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      ...(storageBucket ? { storageBucket } : {}),
      ...(messagingSenderId ? { messagingSenderId } : {}),
      appId,
      ...(measurementId ? { measurementId } : {}),
    },
    databaseId,
  };
}

/**
 * Resolves Firebase settings as a coherent unit so credentials from different
 * projects are never mixed together:
 * 1. Complete runtime window config (injected by server.ts in production)
 * 2. Complete VITE_FIREBASE_* environment override
 * 3. Provisioned firebase-applet-config.json fallback
 */
export function resolveFirebaseSettings(sources: {
  runtime?: RawFirebaseInput;
  env?: RawFirebaseInput;
  appletConfig?: RawFirebaseInput;
}): ResolvedFirebaseSettings {
  const { runtime, env, appletConfig } = sources;

  const runtimeMissing = missingRequiredKeys(runtime);
  if (runtime && runtimeMissing.length === 0) {
    return {
      ...normalize(runtime),
      source: 'runtime',
    };
  }

  const envMissing = missingRequiredKeys(env);
  if (env && envMissing.length === 0) {
    return {
      ...normalize(env),
      source: 'env',
    };
  }

  const appletMissing = missingRequiredKeys(appletConfig);
  if (appletConfig && appletMissing.length === 0) {
    const normalized = normalize(appletConfig);
    let warning: string | undefined;
    if (hasAnyCoreKey(env)) {
      warning = `Incomplete VITE_FIREBASE_* configuration (missing: ${envMissing.join(', ')}). Falling back to firebase-applet-config.json (project: ${normalized.config.projectId}).`;
    } else if (hasAnyCoreKey(runtime)) {
      warning = `Incomplete runtime Firebase configuration (missing: ${runtimeMissing.join(', ')}). Falling back to firebase-applet-config.json (project: ${normalized.config.projectId}).`;
    }
    return {
      ...normalized,
      source: 'applet-config',
      ...(warning ? { warning } : {}),
    };
  }

  const missing = hasAnyCoreKey(env)
    ? envMissing
    : hasAnyCoreKey(runtime)
      ? runtimeMissing
      : appletMissing;
  throw new Error(
    `Missing Firebase configuration (${missing.join(', ')}). Add these keys in Settings -> Secrets and restart the preview.`,
  );
}
