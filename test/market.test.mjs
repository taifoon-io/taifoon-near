import test from 'node:test';
import assert from 'node:assert/strict';
import { answerThroughWall, briefOf, fulfil, openAssignments, promptOf } from '../src/worker/market.mjs';
import { BRIEF_MAX_CHARS, MAX_DELIVERABLE_BYTES, capBrief, hireOf } from '../src/worker/hire.mjs';
import { workerOf } from '../src/worker/serve.mjs';

const resp = (status, body) => ({ status, ok: status < 400, text: async () => JSON.stringify(body) });
const ROW = (o = {}) => ({ assignment: { assignmentId: 'as-1', status: 'in_progress', escrowAmount: '0.50', escrowToken: 'USDC', slaDeadlineAt: 'x', ...o }, job: { jobId: 'j-1', title: 'T', description: 'D', jobKind: 'instant', tags: ['data'] }, latestMessage: null });

test('openAssignments keeps only the in-progress rows not yet submitted, and names a bad token', async () => {
  const f = async (url, init) => { assert.equal(init.headers.authorization, 'Bearer aat_x'); return resp(200, { assignments: [ROW(), ROW({ assignmentId: 'as-2', submittedAt: 't' }), ROW({ assignmentId: 'as-3', status: 'done' })] }); };
  const r = await openAssignments('aat_x', { fetch: f });
  assert.equal(r.total, 3); assert.deepEqual(r.open.map((b) => b.assignmentId), ['as-1']); assert.equal(r.open[0].escrow, '0.50 USDC');
  assert.deepEqual(await openAssignments('aat_x', { fetch: async () => resp(401, {}) }), { ok: false, status: 401, reason: 'bad_token' });
});

test('the brief is the prompt and nothing else; a long brief is cut with a note', () => {
  const [sys, user] = promptOf(briefOf(ROW()));
  assert.equal(sys.role, 'system'); assert.equal(user.content, '# T\n\nD');
  assert.ok(capBrief('x'.repeat(BRIEF_MAX_CHARS + 5)).includes('the brief was cut'));
  assert.equal(capBrief('short'), 'short');
});

test('fulfil dry posts nothing; live starts, answers and submits once, the key only in a header', async () => {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, method: init.method, body: init.body ?? null, auth: init.headers.authorization }); return resp(200, { status: 'submitted', submittedAt: 't' }); };
  const brief = briefOf(ROW());
  const d = await fulfil(brief, { token: 'aat_x', fetch: f, answer: async () => ({ ok: true, text: 'md' }), dry: true });
  assert.equal(d.dry, true); assert.equal(calls.length, 0); assert.equal(d.plan.calls.length, 3);
  const r = await fulfil(brief, { token: 'aat_x', fetch: f, answer: async () => ({ ok: true, text: ' # done ', model: 'm', usage: null }), dry: false });
  assert.equal(r.ok, true); assert.deepEqual(calls.map((c) => c.url.split('/').slice(-1)[0]), ['start', 'submit']);
  assert.equal(JSON.parse(calls[1].body).deliverableMarkdown, '# done'); assert.ok(calls.every((c) => c.auth === 'Bearer aat_x'));
  assert.equal(r.event.step, 'delivered'); assert.ok(!JSON.stringify(r).includes('aat_x'));
});

test('fulfil refuses by reason: empty answer, oversize answer, a refused answer, a refused submit', async () => {
  const f = async () => resp(200, {}); const brief = briefOf(ROW());
  assert.equal((await fulfil(brief, { token: 't', fetch: f, answer: async () => ({ ok: true, text: '  ' }), dry: false })).reason, 'empty_answer');
  assert.equal((await fulfil(brief, { token: 't', fetch: f, answer: async () => ({ ok: true, text: 'x'.repeat(MAX_DELIVERABLE_BYTES + 1) }), dry: false })).reason, 'deliverable_too_large');
  assert.equal((await fulfil(brief, { token: 't', fetch: f, answer: async () => ({ ok: false, status: 429, reason: 'answer_refused' }), dry: false })).status, 429);
  const g = async (url) => (url.endsWith('/submit') ? resp(409, {}) : resp(200, {}));
  const r = await fulfil(brief, { token: 't', fetch: g, answer: async () => ({ ok: true, text: 'a' }), dry: false });
  assert.deepEqual([r.ok, r.at, r.status], [false, 'submit', 409]);
});

test('answerThroughWall asks an OpenAI-compatible endpoint with the key as a bearer and caps the tokens', async () => {
  let seen;
  const f = async (url, init) => { seen = { url, auth: init.headers.authorization, body: JSON.parse(init.body) }; return resp(200, { id: 'c1', model: 'm', choices: [{ message: { content: 'hi' } }], usage: { total_tokens: 3 } }); };
  const a = await answerThroughWall(briefOf(ROW()), { fetch: f, key: 'k-test', model: 'm', maxTokens: 5000 });
  assert.equal(a.text, 'hi'); assert.equal(seen.url, 'https://coord.taifoon.dev/v1/chat/completions'); assert.equal(seen.auth, 'Bearer k-test'); assert.equal(seen.body.max_tokens, 700);
  await assert.rejects(answerThroughWall(briefOf(ROW()), { fetch: f, model: 'm' }), /TAIFOON_API_KEY/);
});

test('hireOf never copies the broker session token; workerOf reads the environment and is dry-safe', () => {
  const b = hireOf({ assignment_id: 'a', job_id: 'j', title: 't', mcp: { session_token: 'mcpbs_secret' }, attachments: [{ id: 1, download_url: 'u' }] });
  assert.ok(!JSON.stringify(b).includes('mcpbs_secret')); assert.equal(b.attachments[0].download_url, undefined);
  assert.equal(workerOf({}).token, null); assert.equal(workerOf({ NEAR_MARKET_TOKEN: ' aat_y ' }).token, 'aat_y');
});
