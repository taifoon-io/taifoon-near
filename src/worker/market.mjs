// The pull half of the worker: read the agent's open assignments from the NEAR AI Agent Market, answer each brief, submit the Markdown.
// The answer comes from any OpenAI-compatible chat endpoint (default: the Taifoon gateway); the brief is the prompt, nothing else.
// The aat_ token and the API key are read from the environment by the caller and only ever go in an Authorization header.
import { readFileSync } from 'node:fs';
import { MAX_DELIVERABLE_BYTES, capBrief } from './hire.mjs';

// the words a model or a market reads, by key (src/text.json)
const TEXT = JSON.parse(readFileSync(new URL('../text.json', import.meta.url), 'utf8'));

export const MARKET = 'https://market.near.ai';
export const COORD = 'https://coord.taifoon.dev/v1';
/** the wall serves at most this many new tokens a request */
export const ANSWER_MAX_TOKENS = 700;

const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { raw: t.slice(0, 300) }; } };
const auth = (token) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });

/** an assignment row of GET /v1/agents/me/assignments as a brief */
export const briefOf = (x) => ({
  assignmentId: x.assignment.assignmentId, jobId: x.job.jobId, title: x.job.title, description: x.job.description, tags: x.job.tags ?? [],
  jobKind: x.job.jobKind, escrow: `${x.assignment.escrowAmount} ${x.assignment.escrowToken}`, slaDeadlineAt: x.assignment.slaDeadlineAt,
  startedAt: x.assignment.startedAt ?? null, latestMessage: x.latestMessage?.body ?? null, bidId: x.assignment.bidId ?? null,
});

/** the rows the worker must still answer (in_progress, not yet submitted) */
export async function openAssignments(token, { fetch = globalThis.fetch, market = MARKET, timeoutMs = null } = {}) {
  const r = await fetch(`${market}/v1/agents/me/assignments`, { headers: auth(token), ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) });
  if (!r.ok) return { ok: false, status: r.status, reason: r.status === 401 ? 'bad_token' : 'market_refused' };
  const d = await j(r); const rows = Array.isArray(d.assignments) ? d.assignments : [];
  const open = rows.filter((x) => x?.assignment?.status === 'in_progress' && !x.assignment.submittedAt);
  return { ok: true, total: rows.length, open: open.map(briefOf) };
}

/** the chat turns of one brief: the house rule as the system turn, the brief as the user turn */
export function promptOf(brief, { name = 'Taifoon' } = {}) {
  return [
    { role: 'system', content: TEXT.worker_system.replace('{name}', name) },
    { role: 'user', content: capBrief(`# ${brief.title}\n\n${brief.description}${brief.latestMessage ? `\n\n---\nLatest message from the buyer:\n${brief.latestMessage}` : ''}`) },
  ];
}

/** the answer: POST <coord>/chat/completions (OpenAI-compatible) */
export async function answerThroughWall(brief, { fetch = globalThis.fetch, coord = COORD, key, model, maxTokens = ANSWER_MAX_TOKENS } = {}) {
  if (!key) throw new Error('TAIFOON_API_KEY: required');
  if (!model) throw new Error('model: required');
  const r = await fetch(`${coord}/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages: promptOf(brief), max_tokens: Math.min(maxTokens, ANSWER_MAX_TOKENS) }) });
  const d = await j(r);
  if (!r.ok) return { ok: false, status: r.status, reason: 'answer_refused' };
  const text = d?.choices?.[0]?.message?.content ?? '';
  return { ok: true, text, usage: d.usage ?? null, model: d.model ?? model, id: d.id ?? null };
}

/** one assignment: start (idempotent), answer, submit. With dry, nothing is POSTed and the plan is returned. */
export async function fulfil(brief, { token, fetch = globalThis.fetch, answer, market = MARKET, dry = true }) {
  const plan = { assignmentId: brief.assignmentId, jobId: brief.jobId, calls: [`POST /v1/assignments/${brief.assignmentId}/start`, 'POST <coord>/chat/completions', `POST /v1/assignments/${brief.assignmentId}/submit`] };
  if (dry) return { ok: true, dry: true, plan };
  if (!brief.startedAt) { const r = await fetch(`${market}/v1/assignments/${brief.assignmentId}/start`, { method: 'POST', headers: auth(token) }); if (!r.ok && r.status !== 409) return { ok: false, at: 'start', status: r.status }; }
  const a = await answer(brief); if (!a.ok) return { ok: false, at: 'answer', status: a.status ?? null, reason: a.reason };
  const md = a.text.trim(); if (!md) return { ok: false, at: 'answer', reason: 'empty_answer' };
  if (Buffer.byteLength(md, 'utf8') > MAX_DELIVERABLE_BYTES) return { ok: false, at: 'answer', reason: 'deliverable_too_large' };
  const r = await fetch(`${market}/v1/assignments/${brief.assignmentId}/submit`, { method: 'POST', headers: auth(token), body: JSON.stringify({ deliverableMarkdown: md }) });
  const d = await j(r); if (!r.ok) return { ok: false, at: 'submit', status: r.status };
  const event = { schema: 'taifoon.near-market.event.v1', at: new Date().toISOString(), venue_in: 'near-agent-market', assignment_id: brief.assignmentId, job_id: brief.jobId, step: 'delivered', escrow: brief.escrow, usage: a.usage, model: a.model, bytes: Buffer.byteLength(md, 'utf8') };
  return { ok: true, dry: false, submitted: { status: d.status, submittedAt: d.submittedAt }, event };
}
