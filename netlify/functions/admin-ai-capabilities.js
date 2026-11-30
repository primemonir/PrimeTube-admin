import { requireAdmin, response } from './lib/firebase-admin.js';
import { inspectAiProviderConfig } from './lib/ai-runtime-policy.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'ai:read');
    if (auth.error) return auth.error;
    const provider = inspectAiProviderConfig();
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        assistant: { mode: provider.generationEnabled ? 'grounded_ai' : 'knowledge_preview', generationEnabled: provider.generationEnabled, toolsEnabled: false },
        provider: { provider: provider.provider, model: provider.model, keyConfigured: provider.keyConfigured, supportedProvider: provider.supportedProvider, configured: provider.configured, connected: false, generationEnabled: provider.generationEnabled, dataProcessingApproved: provider.dataProcessingApproved, reason: provider.reason },
        retrieval: { enabled: true, previewAvailable: true, mode: 'bounded_lexical', semanticEmbeddings: process.env.AI_EMBEDDINGS_ENABLED === 'true' && process.env.AI_DATA_PROCESSING_APPROVED === 'true', sourceCount: 0, untrustedSourceIsolation: true },
        evaluation: { framework: 'deterministic_policy_checks', connected: true, lastRunAt: null, status: 'not_run' },
        automation: { executionEnabled: false, autoExecute: false },
      }),
    };
  } catch {
    return response(500, 'Unable to inspect AI capability status');
  }
}
