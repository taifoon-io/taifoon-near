// The worker's dry run, end to end and offline from the market: a signed hire.created is posted to the receiver on a loopback port,
// the receiver answers 2xx at once, and the worker plans the three calls it would make. Nothing is posted to the market and no
// answer is bought. The signing secret is generated for the run and never leaves the process.
import { createHmac, randomBytes } from 'node:crypto';
import { WORDS } from '../rail.mjs';
import { fulfil, openAssignments } from './market.mjs';
import { startServer } from './webhook.mjs';

/** a signed hire.created body as the market sends it, with a sample brief */
export function signedSample({ secret, now = Math.floor(Date.now() / 1000) } = {}) {
  const body = JSON.stringify({ event: 'hire.created', assignment_id: 'sample-assignment', job_id: 'sample-job', ...WORDS.text.sample_hire, kind: 'instant', amount: '0.01', token: 'USDC' });
  const timestamp = String(now);
  return { body, headers: { 'content-type': 'application/json', 'x-market-timestamp': timestamp, 'x-market-delivery': 'sample-delivery', 'x-market-signature': `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}` } };
}

/** the dry run: { ok, status, planned: [steps], calls, posted: 0 } or { ok: false, reason }; with a market token, also the count of open assignments (a read) */
export async function dryRun({ token = null, fetchImpl = globalThis.fetch } = {}) {
  const secret = randomBytes(24).toString('hex');
  let resolvePlan; const planned = new Promise((r) => { resolvePlan = r; });
  const server = await startServer({ port: 0, secret, dry: true, log: () => {}, onHire: async (brief, meta) => { const r = await fulfil(brief, { dry: meta.dry, token: null }); resolvePlan(r); return r; } });
  try {
    const { port } = server.address();
    const { body, headers } = signedSample({ secret });
    const res = await fetchImpl(`http://127.0.0.1:${port}/near-market/webhook`, { method: 'POST', headers, body });
    const plan = await Promise.race([planned, new Promise((r) => setTimeout(() => r(null), 5000))]);
    if (!res.ok || !plan?.plan) return { ok: false, reason: 'hire_not_planned', status: res.status };
    const open = token ? await openAssignments(token, { fetch: fetchImpl, timeoutMs: 15_000 }) : null;
    return { ok: true, status: res.status, planned: plan.plan.steps, calls: plan.plan.calls, posted: 0, ...(open ? { assignments: open.ok ? { open: open.open.length } : { refused: open.reason } } : {}) };
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
}
