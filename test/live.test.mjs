// Live, against market.near.ai, our listings' A2A endpoints, 1Click and NEAR AI Cloud (LIVE=1). Reads only: nothing is signed,
// deposited, posted or paid. The attestation of a model is verified here under a nonce of ours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAIL, card, discover, dryRun, enclave, quote, terms } from '../src/index.mjs';

const live = { skip: process.env.LIVE !== '1' && 'set LIVE=1 to read the live endpoints' };

test('the market lists our agents, each with an A2A endpoint', live, async () => {
  const d = await discover();
  assert.ok(d.agents.length > 0);
  assert.ok(d.agents.every((a) => a.handle.startsWith(RAIL.market.handle) && a.a2a.startsWith('https://')));
});

test('a listing serves an A2A agent card with a JSON-RPC interface', live, async () => {
  const c = await card();
  assert.equal(c.interface.binding, 'JSONRPC');
  assert.match(c.interface.url, /^https:\/\//);
});

test('an unpaid SendMessage answers 402 with an exact entry for USDC on NEAR', live, async () => {
  const t = await terms();
  assert.equal(t.status, 402);
  assert.equal(t.x402Version, RAIL.market.x402_version);
  assert.ok(t.entry, 'the 402 offers the exact entry on near:mainnet');
  assert.ok(Number(t.entry.amount) > 0);
});

test('1Click answers a dry quote: no deposit address is issued', live, async () => {
  const q = await quote({ usdc: 1 });
  assert.equal(q.ok, true);
  assert.equal(q.dry, true);
  assert.equal(q.depositAddressIssued, false);
  assert.equal(q.amountOut, '1000000');
});

test('a NEAR AI Cloud model passes the enclave check: the quote, the signer binding and our nonce', live, async () => {
  const e = await enclave();
  assert.equal(e.ok, true);
  assert.ok(e.signers.length > 0);
  assert.ok(e.signers.every((s) => s.checks.intel && s.checks.report_data && s.checks.request_nonce));
});

test('the worker dry run plans a hire and posts nothing', live, async () => {
  const r = await dryRun();
  assert.deepEqual([r.ok, r.posted], [true, 0]);
});
