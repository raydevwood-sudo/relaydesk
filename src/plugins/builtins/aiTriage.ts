import type { RelayPlugin } from '../types';

export const AI_TRIAGE_PLUGIN_ID = 'ai-triage';

export const aiTriagePlugin: RelayPlugin = {
  id: AI_TRIAGE_PLUGIN_ID,
  name: 'AI Duplicate & Scope Check',
  version: '1.0.0',
  category: 'routing',
  description:
    'Optional on-demand Gemini triage check that flags semantic duplicates and multi-issue tickets when clicked. Turning this off hides the AI button while keeping free local duplicate detection active.',
  capabilities: ['On-demand semantic check', 'Multi-issue detection', 'Operator-controlled toggle'],
  requiredServerSecrets: ['GEMINI_API_KEY'],
  configFields: [],
  defaultConfig: {
    id: AI_TRIAGE_PLUGIN_ID,
    enabled: false,
  },
  isServerReady: (status) => Boolean(status?.gemini?.apiKeyConfigured),
};
