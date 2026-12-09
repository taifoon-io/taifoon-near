// The push half of the worker: the NEAR AI Agent Market (market.near.ai) is the A2A server for https://<handle>.market.near.ai. A caller pays the
// 402 there (USDC, escrowed at the marketplace) and the market POSTs `hire.created` here, signed
// `X-Market-Signature: sha256=<hex HMAC-SHA256(secret, "<X-Market-Timestamp>.<raw body>")>`.
// We answer 2xx at once (that stamps the start; the caller blocks about 60 s on the connection), then fulfil in the background:
// start (idempotent), our answer, POST /v1/assignments/{id}/submit.
// No dependency: node:http and node:crypto. The secret, the aat_ token, the API key and `mcp.session_token` never reach a log line.
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { hireOf } from './hire.mjs';

export const SCHEMA = 'taifoon.near-market.event.v1';
export const VENUE = 'near-agent-market';
export const MAX_SKEW_SECONDS = 300;
export const MAX_BODY_BYTES = 1024 * 1024;
export const DEFAULT_PATH = '/near-market/webhook';
export const DEFAULT_PORT = 8630;
const SIG_RE = /^sha256=([0-9a-f]{64})$/i;

/**
 * The market's signature check: constant-time over the hex digest, the timestamp within ±MAX_SKEW_SECONDS of `now`.
 * The signed material is the literal bytes `<ascii timestamp>.<raw body>` — rawBody is the request body as received, never re-serialised.
 * Returns { ok: true } or { ok: false, why } where why ∈ no_secret · no_timestamp · stale · no_signature · bad_signature.
 */
export function verifySignature(secret, timestamp, rawBody, header, { now = Math.floor(Date.now() / 1000), maxSkew = MAX_SKEW_SECONDS } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) return { ok: false, why: 'no_secret' };
  const ts = String(timestamp ?? '');
  if (!/^\d{1,12}$/.test(ts)) return { ok: false, why: 'no_timestamp' };
  if (Math.abs(now - Number(ts)) > maxSkew) return { ok: false, why: 'stale' };
  const m = SIG_RE.exec(String(header ?? '').trim());
  if (!m) return { ok: false, why: 'no_signature' };
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const expected = createHmac('sha256', secret).update(`${ts}.`).update(body).digest();
  const given = Buffer.from(m[1], 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, why: 'bad_signature' };
  return { ok: true };
}

/** the hire.created event as the job brief: named fields only, `mcp` (its session_token is a secret) is never copied */
export const briefFromHire = hireOf;

/** the fields an event line may carry: ids, amounts and short enums, never a text field written by the other party, never a credential */
const EVENT_LINE = Object.freeze({ shape:
  ['assignment_id', 'job_id', 'hire_id', 'message_id', 'dispute_id', 'agent_id', 'amount', 'token', 'reason', 'ruling', 'confidence', 'worker_bps', 'bond_outcome', 'disposition', 'kind', 'sla_seconds'] });

/** the one event line per delivery */
export function eventLine(step, b = {}, extra = {}) {
  const line = { schema: SCHEMA, at: new Date().toISOString(), venue_in: VENUE, step, origin: 'webhook' };
  for (const k of EVENT_LINE.shape) if (b[k] != null) line[k] = b[k];
  if (b.mcp?.expires_at) line.mcp_expires_at = b.mcp.expires_at; // the broker session's expiry, never its token
  return Object.assign(line, extra);
}

/** a bounded seen-set for the at-least-once delivery (dedupe on X-Market-Delivery, and on (event, assignment_id) for the once-per-assignment events) */
export function seenSet(cap = 5000) {
  const s = new Set();
  return { has: (k) => s.has(k), add: (k) => { if (s.size >= cap) s.delete(s.values().next().value); s.add(k); }, size: () => s.size };
}

const ONCE_PER_ASSIGNMENT = new Set(['hire.created', 'hire.accepted', 'hire.refunded']);
const readBody = (req, max) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > max) { reject(Object.assign(new Error('body too large'), { code: 413 })); req.destroy(); return; } chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const send = (res, status, obj, headers = {}) => { const s = JSON.stringify(obj); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s), ...headers }); res.end(s); };
const NO_STORE = { 'cache-control': 'no-store' };

/**
 * The request handler, exported for tests. `onHire(brief, meta)` runs AFTER the 2xx is on the wire and returns the fulfil result ({ ok, event?, at?, why? });
 * `log(line)` receives exactly one JSON-able line per request (plus one line for what onHire / onEvent did after the 2xx).
 * `onEvent(event, body, meta)`: optional, any other signed event after its 2xx (hire.accepted). `secret` is the sealed webhook secret (NEAR_MARKET_WEBHOOK_SECRET).
 * `secretFor(agent)`: optional, an agent registered with its own signing secret is verified with that secret alone on its path; every
 * other path keeps the shared one.
 * `record(event, body)`: optional, called once a body's signature held.
 */
export function createHandler({ secret, secretFor = null, onHire, onEvent = null, log = (l) => console.log(JSON.stringify(l)), path = DEFAULT_PATH, now, seen = seenSet(), dry = false, commit = null, record = null }) {
  const health = `${path.replace(/\/webhook$/, '')}/health`;
  const stats = { started: new Date().toISOString(), received: 0, hires: 0, delivered: 0, failed: 0, rejected: 0, duplicates: 0 };
  return async function handle(req, res) {
    const url = (req.url ?? '/').split('?')[0];
    // the deployed commit, so a deploy can be checked from outside
    if (req.method === 'GET' && (url === health || url === '/health')) return send(res, 200, { ok: true, schema: SCHEMA, venue: VENUE, dry, commit, ...stats, seen: seen.size() });
    // one receiver for several agents: hire.created does not name the agent, its webhook path does
    // (<path> = the default agent; <path>/<handle> = another). The handle is checked by shape here.
    let agent = null;
    if (url !== path) {
      const m = url.startsWith(`${path}/`) ? /^[a-z][a-z0-9-]{2,29}$/.exec(url.slice(path.length + 1)) : null;
      if (!m) return send(res, 404, { ok: false, why: 'not here' });
      agent = m[0];
    }
    if (req.method !== 'POST') return send(res, 405, { ok: false, why: 'POST only' });
    stats.received++;
    let raw; try { raw = await readBody(req, MAX_BODY_BYTES); } catch (e) { stats.rejected++; log(eventLine('webhook.rejected', {}, { why: e.code === 413 ? 'body_too_large' : 'body_unreadable' })); return send(res, e.code === 413 ? 413 : 400, { ok: false }); }
    const h = req.headers; const delivery = typeof h['x-market-delivery'] === 'string' ? h['x-market-delivery'].slice(0, 120) : null;
    const own = agent && typeof secretFor === 'function' ? secretFor(agent) : null;
    const v = verifySignature(own || secret, h['x-market-timestamp'], raw, h['x-market-signature'], now ? { now: now() } : {});
    if (!v.ok) { stats.rejected++; log(eventLine('webhook.rejected', {}, { why: v.why, delivery, event: typeof h['x-market-event'] === 'string' ? h['x-market-event'].slice(0, 60) : null })); return send(res, 401, { ok: false, why: v.why }); }
    let b; try { b = JSON.parse(raw.toString('utf8')); if (!b || typeof b !== 'object' || typeof b.event !== 'string') throw new Error('shape'); } catch { stats.rejected++; log(eventLine('webhook.rejected', {}, { why: 'bad_json', delivery })); return send(res, 400, { ok: false, why: 'bad_json' }); }
    const event = b.event;
    // the recorder keeps a signed body once, off unless one is passed
    if (record) { try { record(event, b); } catch { /* a recording never stops a delivery */ } }
    if (event === 'webhook.ping') { log(eventLine('ping', { agent_id: b.agent_id }, { delivery, agent, test: b.test === true })); return send(res, 200, { ok: true, pong: true }); }
    // at-least-once: the delivery id first, then (event, assignment_id) for the once-per-assignment events
    const keys = [delivery ? `d:${delivery}` : null, ONCE_PER_ASSIGNMENT.has(event) && b.assignment_id ? `${agent ?? '-'}:${event}:${b.assignment_id}` : null].filter(Boolean);
    if (keys.some((k) => seen.has(k))) { stats.duplicates++; log(eventLine(event, b, { delivery, duplicate: true })); return send(res, 200, { ok: true, duplicate: true }); }
    for (const k of keys) seen.add(k);
    if (event !== 'hire.created') {
      log(eventLine(event, b, { delivery, ...(typeof b.feedback === 'string' ? { feedback_chars: b.feedback.length } : {}), ...(typeof b.body === 'string' ? { body_chars: b.body.length } : {}) }));
      send(res, 200, { ok: true });
      // an event after the hire (hire.accepted) runs after the 2xx, like the hire itself
      if (onEvent) setImmediate(async () => { try { const r = await onEvent(event, b, { delivery, agent, dry }); if (r) log(eventLine(`${event}.applied`, b, { delivery, agent, ok: r.ok !== false, sale_key: r.sale_key ?? null, posted: r.posted ?? null, why: typeof r.why === 'string' ? r.why.slice(0, 200) : null })); } catch (e) { log(eventLine(`${event}.failed`, b, { delivery, why: String(e?.message ?? e).slice(0, 200) })); } });
      return;
    }
    if (!b.assignment_id || !b.job_id) { stats.rejected++; log(eventLine('webhook.rejected', b, { why: 'hire_without_ids', delivery })); return send(res, 400, { ok: false, why: 'hire_without_ids' }); }
    stats.hires++;
    const brief = briefFromHire(b);
    log(eventLine('hired', b, { delivery, agent, title_chars: brief.title.length, description_chars: brief.description.length, attachments: brief.attachments.length, dry }));
    send(res, 200, { ok: true, accepted: true, assignment_id: b.assignment_id }); // the 2xx stamps started_at; the work comes after
    setImmediate(async () => {
      try {
        const r = await onHire(brief, { delivery, dry, agent });
        if (r?.ok && r.held) { stats.held = (stats.held ?? 0) + 1; log(r.event ?? eventLine('held_for_bid', b, { delivery, agent })); }
        else if (r?.ok) { stats.delivered++; log(r.event ?? eventLine(r.dry ? 'planned' : 'delivered', b, { delivery, dry: !!r.dry })); }
        else { stats.failed++; log(eventLine('failed', b, { delivery, agent, at: r?.at ?? null, status: r?.status ?? null, why: typeof r?.why === 'string' ? r.why.slice(0, 200) : null })); }
      } catch (e) { stats.failed++; log(eventLine('failed', b, { delivery, at: 'onHire', why: String(e?.message ?? e).slice(0, 200) })); }
    });
  };
}

/** the server: loopback only, nginx (api.taifoon.dev) terminates TLS and forwards /near-market/webhook */
export function startServer({ port = DEFAULT_PORT, host = '127.0.0.1', ...rest }) {
  const server = createServer(createHandler(rest));
  server.requestTimeout = 20_000; server.headersTimeout = 10_000; server.keepAliveTimeout = 5_000;
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server)); });
}
