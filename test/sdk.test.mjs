// The library and the CLI against fakes of the market: nothing leaves the process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RAIL, WORDS, a2aUrl, card, discover, dryRun, listAgent, terms, units } from '../src/index.mjs';

const json = (status, body) => ({ status, ok: status < 400, text: async () => JSON.stringify(body), json: async () => body });
const withFetch = async (impl, fn) => { const real = globalThis.fetch; globalThis.fetch = impl; try { return await fn(); } finally { globalThis.fetch = real; } };

test('the vendored rail has the shape the code reads, and the A2A url is built from it', () => {
  assert.equal(RAIL.network, 'near:mainnet');
  assert.equal(RAIL.token.intents_id, `nep141:${RAIL.token.asset}`);
  assert.equal(a2aUrl('h'), `https://h.${new URL(RAIL.market.origin).host}${RAIL.market.a2a_path}`);
  assert.equal(units('10000'), '0.01'); assert.equal(units('1012835'), '1.012835'); assert.equal(units('1000000'), '1'); assert.equal(units('0'), '0');
});

test('discover keeps the listings of the vendored handle, reads the public search once, and names an unreadable market', async () => {
  const seen = [];
  const rows = [{ handle: 'taifoon', name: 'A', category: 'data', listing_status: 'live' }, { handle: 'taifoon-x', name: 'B', category: 'finance', listing_status: 'live' }, { handle: 'other', name: 'C' }];
  const d = await withFetch(async (url) => { seen.push(String(url)); return json(200, { agents: rows }); }, () => discover());
  assert.deepEqual(d.agents.map((a) => a.handle), ['taifoon', 'taifoon-x']);
  assert.equal(seen.length, 1); assert.ok(seen[0].startsWith(`${RAIL.market.origin}/v1/agents?q=${RAIL.market.handle}`));
  await assert.rejects(withFetch(async () => json(503, {}), () => discover()), /market_unreadable_503/);
});

test('card reads the A2A card of a listing; an unknown handle is a named refusal and a bad handle is refused before any read', async () => {
  const c = await withFetch(async (url) => { assert.ok(String(url).endsWith('/.well-known/agent-card.json')); return json(200, { name: 'N', version: 'v', supportedInterfaces: [{ url: 'https://h/a2a/v1', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }], skills: [{ id: 's' }], provider: { url: 'https://p' } }); }, () => card('taifoon-data'));
  assert.deepEqual([c.name, c.interface.url, c.skills, c.page], ['N', 'https://h/a2a/v1', ['s'], 'https://p']);
  await assert.rejects(withFetch(async () => json(404, {}), () => card('nothing-here')), /no listing/);
  await assert.rejects(card('Bad Handle'), /lowercase/);
});

test('terms is an unpaid SendMessage with no payment header; the exact entry is the one on near:mainnet in the vendored asset', async () => {
  const seen = [];
  const accepts = [{ scheme: 'exact', network: 'eip155:8453', amount: '10000', asset: '0xabc' }, { scheme: 'exact', network: RAIL.network, amount: '10000', asset: RAIL.token.asset, payTo: 'p', maxTimeoutSeconds: 1200 }];
  const t = await withFetch(async (url, init) => { seen.push({ url: String(url), init }); return json(402, { x402Version: 2, accepts }); }, () => terms());
  assert.equal(t.status, 402); assert.equal(t.entry.network, RAIL.network);
  assert.equal(seen[0].init.method, 'POST'); assert.ok(!Object.keys(seen[0].init.headers).some((h) => /payment/i.test(h)));
  assert.equal(JSON.parse(seen[0].init.body).method, 'SendMessage');
  const none = await withFetch(async () => json(402, { accepts: [accepts[0]] }), () => terms());
  assert.equal(none.entry, null);
});

test('list shows the request unless --send, and refuses a send without a key', async () => {
  const r = await listAgent({ cardUrl: 'https://a/card.json' });
  assert.deepEqual([r.request.method, r.request.body.card_url, r.status], ['POST', 'https://a/card.json', undefined]);
  await assert.rejects(listAgent({ cardUrl: 'https://a/card.json', send: true }), /key/);
});

test('the worker dry run receives a signed hire, answers 2xx, plans start, answer, submit and posts nothing', async () => {
  const posts = [];
  const real = globalThis.fetch;
  const r = await dryRun({ fetchImpl: (url, init) => { if (!String(url).startsWith('http://127.0.0.1')) posts.push(String(url)); return real(url, init); } });
  assert.deepEqual([r.ok, r.status, r.planned, r.posted], [true, 200, ['start', 'answer', 'submit'], 0]);
  assert.deepEqual(posts, []);
});

test('every verb of the CLI has its words, every last line is used, and help lists each verb', () => {
  const src = readFileSync(new URL('../bin/cli.mjs', import.meta.url), 'utf8');
  for (const k of Object.keys(WORDS.last)) assert.ok(src.includes(`W.last.${k}`), `last.${k} is used`);
  for (const k of Object.keys(WORDS.refusal)) assert.ok(src.includes(`'${k}'`) || readFileSync(new URL('../src/index.mjs', import.meta.url), 'utf8').includes(`'${k}'`), `refusal.${k} is used`);
  const help = spawnSync('node', ['bin/cli.mjs', 'help'], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  for (const v of Object.keys(WORDS.verbs)) assert.ok(help.stdout.includes(v), v);
});

test('an unknown verb prints the help and exits 1; the worker without --dry is refused by name', () => {
  const run = (...a) => spawnSync('node', ['bin/cli.mjs', ...a], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  assert.equal(run('nothing').status, 1);
  const w = run('worker');
  assert.equal(w.status, 1); assert.match(w.stdout, /^→ worker stopped: /m);
});

test('the repo holds no key, token or secret value', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { if (['node_modules', '.git'].includes(f)) continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk(new URL('..', import.meta.url).pathname);
  const bad = /(aat_|tfr_|sk-|ghp_|AKIA)[A-Za-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|ed25519:[1-9A-HJ-NP-Za-km-z]{60,}(?!.*signature)/;
  for (const f of files.filter((x) => /\.(mjs|json|md|yml|txt|svg|sh)$/.test(x) && !x.endsWith('package-lock.json') && !x.includes('/press/src/'))) assert.ok(!bad.test(readFileSync(f, 'utf8')), f);
});

test('the n8n workflow imports as JSON, the nodes that act on the market ship switched off, and it holds no credential value', () => {
  const w = JSON.parse(readFileSync(new URL('../n8n/23-near-agent-market-worker.json', import.meta.url), 'utf8'));
  const byName = (re) => w.nodes.filter((n) => re.test(n.name));
  assert.ok(byName(/register/i).every((n) => n.disabled) && byName(/Submit the deliverable/).every((n) => n.disabled));
  assert.ok(!/aat_[A-Za-z0-9]{8}|tfr_[A-Za-z0-9]{8}|Bearer [A-Za-z0-9]{20}/.test(JSON.stringify(w)));
});
