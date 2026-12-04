import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { card, terms } from '../demo/near-flow.mjs';

const json = (status, body) => ({ status, ok: status < 400, json: async () => body });

test('card reads the A2A card and names the interface and the skills', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { assert.ok(String(url).endsWith('/.well-known/agent-card.json')); return json(200, { name: 'N', version: 'v', supportedInterfaces: [{ url: 'https://h/a2a/v1', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }], skills: [{ id: 's' }], provider: { organization: 'o' }, documentationUrl: 'd' }); };
  try { const c = await card('https://h'); assert.deepEqual([c.ok, c.a2a[0].url, c.skills], [true, 'https://h/a2a/v1', ['s']]); } finally { globalThis.fetch = real; }
});

test('terms is an unpaid SendMessage: 402 is the pass, and the request carries no payment header', async () => {
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url: String(url), headers: init?.headers ?? {}, method: init?.method ?? 'GET' }); return String(url).endsWith('/a2a/v1') ? json(402, { x402Version: 2, accepts: [{ amount: '10000' }], error: 'x-payment header is required' }) : json(200, { recipients: [] }); };
  try {
    const t = await terms('https://h');
    assert.deepEqual([t.ok, t.status, t.accepts[0].amount], [true, 402, '10000']);
    assert.ok(seen.every((s) => !Object.keys(s.headers).some((h) => /payment/i.test(h))));
    assert.equal(seen[0].method, 'POST');
  } finally { globalThis.fetch = real; }
});

test('the n8n workflow imports as JSON, the nodes that act on the market ship switched off, and it holds no credential value', () => {
  const w = JSON.parse(readFileSync(new URL('../n8n/23-near-agent-market-worker.json', import.meta.url), 'utf8'));
  const byName = (re) => w.nodes.filter((n) => re.test(n.name));
  assert.ok(byName(/register/i).every((n) => n.disabled) && byName(/Submit the deliverable/).every((n) => n.disabled));
  const text = JSON.stringify(w);
  assert.ok(!/aat_[A-Za-z0-9]{8}|tfr_[A-Za-z0-9]{8}|Bearer [A-Za-z0-9]{20}/.test(text));
});

test('the repo holds no key, token or secret value, and no address book', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { if (['node_modules', '.git'].includes(f)) continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk(new URL('..', import.meta.url).pathname);
  const bad = /(aat_|tfr_|sk-|ghp_|AKIA)[A-Za-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|ed25519:[1-9A-HJ-NP-Za-km-z]{60,}(?!.*signature)/;
  for (const f of files.filter((x) => !x.endsWith('package-lock.json') && !x.endsWith('demo.test.mjs'))) assert.ok(!bad.test(readFileSync(f, 'utf8')), f);
});
