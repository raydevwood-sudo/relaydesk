import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OPERATOR_EMAIL,
  DEFAULT_POCKETBASE_URL,
  normalizeBackendProvider,
  resolveBackendConfig,
} from './config';

test('normalizeBackendProvider defaults to firebase and recognizes pocketbase', () => {
  assert.equal(normalizeBackendProvider(undefined), 'firebase');
  assert.equal(normalizeBackendProvider(''), 'firebase');
  assert.equal(normalizeBackendProvider('firebase'), 'firebase');
  assert.equal(normalizeBackendProvider('pocketbase'), 'pocketbase');
  assert.equal(normalizeBackendProvider(' PocketBase '), 'pocketbase');
  assert.equal(normalizeBackendProvider('pb'), 'pocketbase');
  assert.equal(normalizeBackendProvider('unknown'), 'firebase');
});

test('resolveBackendConfig prefers runtime server config over build env and defaults', () => {
  const defaults = resolveBackendConfig({});
  assert.deepEqual(defaults, {
    provider: 'firebase',
    pocketbaseUrl: DEFAULT_POCKETBASE_URL,
    operatorEmail: DEFAULT_OPERATOR_EMAIL,
  });

  const fromEnv = resolveBackendConfig({
    env: {
      provider: 'pocketbase',
      pocketbaseUrl: '/pb/',
      operatorEmail: 'ops@nonprofit.ca',
    },
  });
  assert.deepEqual(fromEnv, {
    provider: 'pocketbase',
    pocketbaseUrl: '/pb',
    operatorEmail: 'ops@nonprofit.ca',
  });

  const fromRuntime = resolveBackendConfig({
    runtime: {
      provider: 'pocketbase',
      pocketbaseUrl: 'https://pb.nonprofit.ca/',
      operatorEmail: 'lead@nonprofit.ca',
    },
    env: {
      provider: 'firebase',
      pocketbaseUrl: '/pb',
      operatorEmail: 'ops@nonprofit.ca',
    },
  });
  assert.deepEqual(fromRuntime, {
    provider: 'pocketbase',
    pocketbaseUrl: 'https://pb.nonprofit.ca',
    operatorEmail: 'lead@nonprofit.ca',
  });
});
