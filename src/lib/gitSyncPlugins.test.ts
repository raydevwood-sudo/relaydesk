import assert from 'node:assert/strict';
import test from 'node:test';
import { getEnabledGitSyncProviders } from './gitSyncPlugins';

test('getEnabledGitSyncProviders returns only enabled Git sync providers', () => {
  assert.deepEqual(getEnabledGitSyncProviders({}), {
    github: false,
    gitlab: false,
    enabledProviders: [],
    anyEnabled: false,
  });

  assert.deepEqual(
    getEnabledGitSyncProviders({
      'github-sync': { enabled: true },
      'gitlab-sync': { enabled: false },
    }),
    {
      github: true,
      gitlab: false,
      enabledProviders: ['github-sync'],
      anyEnabled: true,
    },
  );

  assert.deepEqual(
    getEnabledGitSyncProviders({
      'github-sync': { enabled: false },
      'gitlab-sync': { enabled: true },
    }),
    {
      github: false,
      gitlab: true,
      enabledProviders: ['gitlab-sync'],
      anyEnabled: true,
    },
  );

  assert.deepEqual(
    getEnabledGitSyncProviders({
      'github-sync': { enabled: true },
      'gitlab-sync': { enabled: true },
    }),
    {
      github: true,
      gitlab: true,
      enabledProviders: ['github-sync', 'gitlab-sync'],
      anyEnabled: true,
    },
  );
});
