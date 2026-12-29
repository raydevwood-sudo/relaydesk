import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFirebaseSettings, type RawFirebaseInput } from './firebaseConfig';

const APPLET_CONFIG: RawFirebaseInput = {
  projectId: 'relaydesk-prod-fa4e8',
  appId: '1:13779360022:web:21b8749e9bdca21f221837',
  apiKey: 'AIzaSyTestAppletKey',
  authDomain: 'relaydesk-prod-fa4e8.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-relaydesk-d7572cff-b7cb-4e75-8e2f-4f6f727509b4',
  storageBucket: 'relaydesk-prod-fa4e8.firebasestorage.app',
  messagingSenderId: '13779360022',
  measurementId: '',
};

const CUSTOM_ENV: RawFirebaseInput = {
  projectId: 'custom-proj',
  appId: '1:999:web:abc',
  apiKey: 'AIzaCustomKey',
  authDomain: 'custom-proj.firebaseapp.com',
  databaseId: 'custom-db',
};

test('uses firebase-applet-config.json when runtime and env are empty', () => {
  const result = resolveFirebaseSettings({ appletConfig: APPLET_CONFIG });
  assert.equal(result.source, 'applet-config');
  assert.equal(result.config.projectId, 'relaydesk-prod-fa4e8');
  assert.equal(result.config.appId, '1:13779360022:web:21b8749e9bdca21f221837');
  assert.equal(result.databaseId, 'ai-studio-relaydesk-d7572cff-b7cb-4e75-8e2f-4f6f727509b4');
  assert.equal('measurementId' in result.config, false);
  assert.equal(result.warning, undefined);
});

test('falls back cleanly to applet config without mixing keys when VITE_FIREBASE_APP_ID is missing', () => {
  const partialEnv: RawFirebaseInput = {
    apiKey: 'AIzaPartialKey',
    authDomain: 'partial-proj.firebaseapp.com',
    projectId: 'partial-proj',
    appId: '',
  };
  const result = resolveFirebaseSettings({ env: partialEnv, appletConfig: APPLET_CONFIG });
  assert.equal(result.source, 'applet-config');
  assert.equal(result.config.projectId, 'relaydesk-prod-fa4e8');
  assert.equal(result.config.apiKey, 'AIzaSyTestAppletKey');
  assert.equal(result.config.appId, '1:13779360022:web:21b8749e9bdca21f221837');
  assert.equal(result.databaseId, 'ai-studio-relaydesk-d7572cff-b7cb-4e75-8e2f-4f6f727509b4');
  assert.match(result.warning ?? '', /VITE_FIREBASE_APP_ID/);
});

test('prefers complete runtime config over env and applet config', () => {
  const runtime: RawFirebaseInput = {
    apiKey: ' RuntimeKey ',
    authDomain: ' runtime.firebaseapp.com ',
    projectId: ' runtime-proj ',
    appId: ' 1:777:web:rt ',
    databaseId: '',
  };
  const result = resolveFirebaseSettings({
    runtime,
    env: CUSTOM_ENV,
    appletConfig: APPLET_CONFIG,
  });
  assert.equal(result.source, 'runtime');
  assert.equal(result.config.projectId, 'runtime-proj');
  assert.equal(result.config.apiKey, 'RuntimeKey');
  assert.equal(result.databaseId, '(default)');
});

test('prefers complete env override over applet config', () => {
  const result = resolveFirebaseSettings({
    env: CUSTOM_ENV,
    appletConfig: APPLET_CONFIG,
  });
  assert.equal(result.source, 'env');
  assert.equal(result.config.projectId, 'custom-proj');
  assert.equal(result.databaseId, 'custom-db');
});

test('throws clear error listing missing keys when no valid config source exists', () => {
  assert.throws(
    () =>
      resolveFirebaseSettings({
        env: { apiKey: 'k', authDomain: 'd', projectId: 'p' },
      }),
    /Missing Firebase configuration \(VITE_FIREBASE_APP_ID\)/,
  );
});
