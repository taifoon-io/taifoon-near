import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature, briefFromHire, createHandler, startServer, seenSet, SCHEMA } from '../src/worker/webhook.mjs';

const SECRET = 's'.repeat(40);
const SESSION = 'mcpbs_' + 'z'.repeat(40);
const sign = (secret, ts, raw) => 'sha256=' + createHmac('sha256', secret).update(`${ts}.`).update(raw).digest('hex');
const NOW = 1_800_000_000;

test('verifySignature: ok on the literal "<ts>.<raw body>", bad on a wrong secret, stale past 5 min, malformed header', () => {
  const raw = Buffer.from('{"event":"webhook.ping","x":1}');
  assert.deepEqual(verifySignature(SECRET, String(NOW), raw, sign(SECRET, NOW, raw), { now: NOW + 10 }), { ok: true });
  assert.equal(verifySignature(SECRET, String(NOW), raw, sign(SECRET, NOW, raw).toUpperCase().replace('SHA256', 'sha256'), { now: NOW }).ok, true, 'hex case does not matter');
  assert.equal(verifySignature('x'.repeat(40), String(NOW), raw, sign(SECRET, NOW, raw), { now: NOW }).why, 'bad_signature');
  assert.equal(verifySignature(SECRET, String(NOW), Buffer.from('{"event":"webhook.ping","x":2}'), sign(SECRET, NOW, raw), { now: NOW }).why, 'bad_signature');
  assert.equal(verifySignature(SECRET, String(NOW - 1), raw, sign(SECRET, NOW, raw), { now: NOW }).why, 'bad_signature', 'the timestamp is in the signed material');
  assert.equal(verifySignature(SECRET, String(NOW), raw, sign(SECRET, NOW, raw), { now: NOW + 301 }).why, 'stale');
  assert.equal(verifySignature(SECRET, String(NOW), raw, sign(SECRET, NOW, raw), { now: NOW - 301 }).why, 'stale');
  assert.equal(verifySignature(SECRET, String(NOW), raw, 'md5=abc', { now: NOW }).why, 'no_signature');
  assert.equal(verifySignature(SECRET, String(NOW), raw, 'sha256=' + 'ab'.repeat(31), { now: NOW }).why, 'no_signature');
  assert.equal(verifySignature(SECRET, 'yesterday', raw, sign(SECRET, NOW, raw), { now: NOW }).why, 'no_timestamp');
  assert.equal(verifySignature('short', String(NOW), raw, sign('short', NOW, raw), { now: NOW }).why, 'no_secret');
});

const HIRE = { event: 'hire.created', job_id: 'j-9', assignment_id: 'as-9', bid_id: null, hire_id: 'h-9', title: 'Summarise', description: 'Summarise X in 5 lines', tags: ['data'], amount: '0.50', token: 'USDC', sla_seconds: 3600, sla_deadline_at: '2026-10-24T12:00:00Z', attachments: [{ id: 'f1', filename: 'x.csv', content_type: 'text/csv', byte_size: 12, sha256: 'ab', download_url: '/v1/files/f1' }], mcp: { broker_url: '/mcp', session_token: SESSION, expires_at: '2026-10-25T00:00:00Z' }, kind: 'instant' };

test('briefFromHire carries the brief, never the broker session token', () => {
  const b = briefFromHire(HIRE);
  assert.equal(b.assignmentId, 'as-9'); assert.equal(b.jobId, 'j-9'); assert.equal(b.escrow, '0.50 USDC'); assert.equal(b.jobKind, 'instant'); assert.equal(b.startedAt, null);
  assert.equal(b.attachments.length, 1); assert.equal(b.attachments[0].download_url, undefined);
  assert.ok(!JSON.stringify(b).includes(SESSION) && !JSON.stringify(b).includes('mcp'), 'no mcp in the brief');
});

/** a live server on an ephemeral port, the market's headers built the market's way */
async function up({ onHire, now = () => NOW, dry = false, commit = null } = {}) {
  const lines = []; const hires = [];
  const server = await startServer({ port: 0, secret: SECRET, path: '/near-market/webhook', log: (l) => lines.push(l), now, dry, commit, seen: seenSet(10), onHire: onHire ?? (async (brief, meta) => { hires.push({ brief, meta }); return { ok: true, event: { schema: SCHEMA, step: 'delivered', assignment_id: brief.assignmentId } }; }) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, { secret = SECRET, ts = NOW, delivery = 'd-' + Math.random().toString(36).slice(2), event } = {}) => {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    return fetch(`${base}/near-market/webhook`, { method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'x-market-event': event ?? body.event ?? 'x', 'x-market-delivery': delivery, 'x-market-timestamp': String(ts), 'x-market-signature': sign(secret, ts, Buffer.from(raw)) } });
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  return { server, base, post, lines, hires, settle, close: () => new Promise((r) => server.close(r)) };
}

test('webhook.ping: 2xx, no side effects, one event line; health answers', async () => {
  const s = await up();
  try {
    const r = await s.post({ event: 'webhook.ping', agent_id: 'a-1', delivery_id: 'test-1', test: true }, { delivery: 'test-1' });
    assert.equal(r.status, 200); assert.equal((await r.json()).pong, true);
    await s.settle(); assert.equal(s.hires.length, 0); assert.equal(s.lines.length, 1); assert.equal(s.lines[0].step, 'ping'); assert.equal(s.lines[0].schema, SCHEMA);
    const h = await fetch(`${s.base}/near-market/health`); assert.equal(h.status, 200); const hb = await h.json(); assert.equal(hb.ok, true); assert.equal(hb.received, 1);
    assert.equal((await fetch(`${s.base}/near-market/webhook`)).status, 405); assert.equal((await fetch(`${s.base}/elsewhere`)).status, 404);
  } finally { await s.close(); }
});

test('health names the deployed commit, null when none is known', async () => {
  const C = 'a'.repeat(40);
  const s = await up({ commit: C });
  try { assert.equal((await (await fetch(`${s.base}/near-market/health`)).json()).commit, C); } finally { await s.close(); }
  const t = await up();
  try { assert.equal((await (await fetch(`${t.base}/near-market/health`)).json()).commit, null); } finally { await t.close(); }
});

test('a bad or stale signature is 401 and nothing is fulfilled; a body that is not an event is 400', async () => {
  const s = await up();
  try {
    assert.equal((await s.post(HIRE, { secret: 'w'.repeat(40) })).status, 401);
    assert.equal((await s.post(HIRE, { ts: NOW - 600 })).status, 401);
    assert.equal((await s.post('[1,2]', { event: 'hire.created' })).status, 400);
    await s.settle(); assert.equal(s.hires.length, 0);
    assert.deepEqual(s.lines.map((l) => [l.step, l.why]), [['webhook.rejected', 'bad_signature'], ['webhook.rejected', 'stale'], ['webhook.rejected', 'bad_json']]);
    assert.ok(!JSON.stringify(s.lines).includes(SESSION), 'a rejected hire body leaves no token in the log');
  } finally { await s.close(); }
});

test('hire.created: 2xx before the work, then fulfil gets the brief; a redelivery is not fulfilled twice; no secret in any line', async () => {
  let release; const gate = new Promise((r) => { release = r; }); const seenBriefs = [];
  const s = await up({ onHire: async (brief, meta) => { seenBriefs.push({ brief, meta }); await gate; return { ok: true, dry: false, event: { schema: SCHEMA, step: 'delivered', assignment_id: brief.assignmentId, job_id: brief.jobId } }; } });
  try {
    const t0 = Date.now(); const r = await s.post(HIRE, { delivery: 'd-1' }); const dt = Date.now() - t0;
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, accepted: true, assignment_id: 'as-9' });
    assert.ok(dt < 1000, `the 2xx does not wait for the work (${dt} ms)`);
    await s.settle(); assert.equal(seenBriefs.length, 1); assert.equal(seenBriefs[0].brief.title, 'Summarise'); assert.equal(seenBriefs[0].brief.description, 'Summarise X in 5 lines'); assert.equal(seenBriefs[0].meta.delivery, 'd-1');
    assert.equal((await s.post(HIRE, { delivery: 'd-1' })).status, 200, 'the retry of the same delivery');
    assert.equal((await s.post(HIRE, { delivery: 'd-2' })).status, 200, 'the same assignment under a new delivery id');
    release(); await s.settle();
    assert.equal(seenBriefs.length, 1, 'fulfilled once');
    assert.deepEqual(s.lines.map((l) => l.step), ['hired', 'hire.created', 'hire.created', 'delivered']);
    assert.equal(s.lines[1].duplicate, true); assert.equal(s.lines[0].amount, '0.50'); assert.equal(s.lines[0].mcp_expires_at, '2026-10-25T00:00:00Z');
    const logs = JSON.stringify(s.lines); const briefs = JSON.stringify(seenBriefs);
    assert.ok(!logs.includes(SESSION) && !logs.includes(SECRET) && !logs.includes('Summarise X'), 'no session token, no secret, no brief text in a log line');
    assert.ok(!briefs.includes(SESSION) && !briefs.includes(SECRET), 'no session token, no secret in what fulfil receives');
    const h = await (await fetch(`${s.base}/near-market/health`)).json(); assert.equal(h.hires, 1); assert.equal(h.delivered, 1); assert.equal(h.duplicates, 2);
  } finally { await s.close(); }
});

test('a failed fulfil is one failed line with where and why; other events are one line each with ids only', async () => {
  const s = await up({ onHire: async () => ({ ok: false, at: 'submit', status: 409, why: 'already submitted' }) });
  try {
    assert.equal((await s.post(HIRE)).status, 200); await s.settle();
    assert.equal(s.lines.at(-1).step, 'failed'); assert.equal(s.lines.at(-1).at, 'submit'); assert.equal(s.lines.at(-1).status, 409);
    assert.equal((await s.post({ event: 'hire.refunded', job_id: 'j-9', assignment_id: 'as-9', amount: '0.50', token: 'USDC', reason: 'payment_refused' })).status, 200);
    assert.equal((await s.post({ event: 'hire.changes_requested', job_id: 'j-9', assignment_id: 'as-9', feedback: 'please add sources' })).status, 200);
    assert.equal((await s.post({ event: 'something.new', job_id: 'j-9', assignment_id: 'as-9' })).status, 200, 'unknown events are acknowledged, never retried');
    const [ref, chg] = s.lines.slice(-3);
    assert.equal(ref.step, 'hire.refunded'); assert.equal(ref.reason, 'payment_refused'); assert.equal(chg.feedback_chars, 18); assert.equal(chg.feedback, undefined);
  } finally { await s.close(); }
});

