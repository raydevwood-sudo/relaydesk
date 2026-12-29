import { aiTriagePlugin } from './builtins/aiTriage';
import { autoRouterPlugin } from './builtins/autoRouter';
import { githubSyncPlugin } from './builtins/githubSync';
import { gitlabSyncPlugin } from './builtins/gitlabSync';
import { webhookNotifierPlugin } from './builtins/webhookNotifier';
import { pluginRegistry } from './registry';

let initialized = false;
export function ensurePluginsRegistered() {
  if (initialized) return pluginRegistry;
  initialized = true;
  pluginRegistry.register(githubSyncPlugin);
  pluginRegistry.register(gitlabSyncPlugin);
  pluginRegistry.register(autoRouterPlugin);
  pluginRegistry.register(webhookNotifierPlugin);
  pluginRegistry.register(aiTriagePlugin);
  return pluginRegistry;
}

export { pluginRegistry };
export type { RelayPlugin } from './types';
export type { PluginConfig } from '../lib/types';
