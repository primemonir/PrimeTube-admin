import { requireAdmin, response } from './lib/firebase-admin.js';
import { evaluateSystemReadiness } from './lib/phase7-readiness.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'dashboard:read');
    if (auth.error) return auth.error;

    const { checks, blockers, productionReady } = evaluateSystemReadiness(process.env);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Authorization' },
      body: JSON.stringify({ generatedAt: new Date().toISOString(), environment: 'server', checks, blockers, productionReady }),
    };
  } catch {
    return response(500, 'Unable to evaluate system readiness');
  }
}
