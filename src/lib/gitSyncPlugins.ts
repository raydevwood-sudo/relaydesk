export type GitSyncProviderId = 'github-sync' | 'gitlab-sync';

export interface EnabledGitSyncState {
  github: boolean;
  gitlab: boolean;
  enabledProviders: GitSyncProviderId[];
  anyEnabled: boolean;
}

export function getEnabledGitSyncProviders(
  pluginConfigs: Record<string, { enabled?: boolean } | undefined>,
): EnabledGitSyncState {
  const github = Boolean(pluginConfigs['github-sync']?.enabled);
  const gitlab = Boolean(pluginConfigs['gitlab-sync']?.enabled);
  const enabledProviders: GitSyncProviderId[] = [];
  if (github) enabledProviders.push('github-sync');
  if (gitlab) enabledProviders.push('gitlab-sync');
  return {
    github,
    gitlab,
    enabledProviders,
    anyEnabled: enabledProviders.length > 0,
  };
}
