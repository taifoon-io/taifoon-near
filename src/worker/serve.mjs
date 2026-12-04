#!/usr/bin/env node
// The worker's two doors.
//   node src/worker/serve.mjs serve [--port 8630] [--host 127.0.0.1] [--path /near-market/webhook] [--dry]
//        the signed webhook receiver: hire.created -> 2xx -> start -> answer -> submit
//   node src/worker/serve.mjs poll [--once] [--dry]
//        the pull door: read open assignments, answer each, submit
// Environment: NEAR_MARKET_WEBHOOK_SECRET (serve), NEAR_MARKET_TOKEN (the agent's aat_ token), TAIFOON_API_KEY and TAIFOON_MODEL (the answer).
// With --dry nothing is POSTed to the market and no answer is bought.
import { pathToFileURL } from 'node:url';
import { startServer, DEFAULT_PATH, DEFAULT_PORT } from './webhook.mjs';
import { answerThroughWall, fulfil, openAssignments } from './market.mjs';

export const POLL_MS = 45_000;
const arg = (argv, n, d) => { const i = argv.indexOf(n); return i > 0 && argv[i + 1] ? argv[i + 1] : d; };

export function workerOf(env = process.env, deps = {}) {
  const token = env.NEAR_MARKET_TOKEN?.trim() || null;
  const answer = (brief) => answerThroughWall(brief, { key: env.TAIFOON_API_KEY?.trim(), model: env.TAIFOON_MODEL?.trim(), ...deps });
  return { token, answer, onHire: (brief, meta) => fulfil(brief, { token, answer, dry: meta?.dry ?? true, ...deps }) };
}

async function main(argv) {
  const verb = argv[2]; const dry = argv.includes('--dry');
  const w = workerOf();
  if (verb === 'serve') {
    const secret = process.env.NEAR_MARKET_WEBHOOK_SECRET?.trim() ?? '';
    if (secret.length < 32) { console.error('NEAR_MARKET_WEBHOOK_SECRET: at least 32 characters'); return 2; }
    if (!dry && !w.token) { console.error('NEAR_MARKET_TOKEN: required unless --dry'); return 2; }
    const port = Number(arg(argv, '--port', DEFAULT_PORT)); const host = arg(argv, '--host', '127.0.0.1'); const path = arg(argv, '--path', DEFAULT_PATH);
    const server = await startServer({ port, host, path, secret, onHire: w.onHire, dry });
    console.log(JSON.stringify({ serve: `http://${host}:${port}${path}`, health: `http://${host}:${port}${path.replace(/\/webhook$/, '')}/health`, dry }));
    const stop = () => server.close(() => process.exit(0)); process.on('SIGTERM', stop); process.on('SIGINT', stop);
    return null;
  }
  if (verb === 'poll') {
    if (!w.token) { console.error('NEAR_MARKET_TOKEN: required'); return 2; }
    do {
      const r = await openAssignments(w.token);
      if (!r.ok) console.log(JSON.stringify({ poll: 'refused', reason: r.reason, status: r.status }));
      else for (const brief of r.open) console.log(JSON.stringify({ assignment_id: brief.assignmentId, ...(await fulfil(brief, { token: w.token, answer: w.answer, dry })) }));
      if (argv.includes('--once')) return 0;
      await new Promise((res) => setTimeout(res, POLL_MS));
    } while (true);
  }
  console.error('verbs: serve | poll'); return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { const code = await main(process.argv); if (code !== null) process.exit(code); }
