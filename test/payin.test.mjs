import test from 'node:test';
import assert from 'node:assert/strict';
import { NEAR_ROW, depositCommand, quoteBody, readQuote, summarise } from '../src/payin/oneclick.mjs';

const ARGS = { usdc: 1, refundTo: 'agent.near', recipient: '0x' + '11'.repeat(20), deadline: '2026-12-31T00:00:00Z' };

test('the quote body is a DRY exact-output quote of USDC on NEAR into USDC on Base at the buyer\'s own address', () => {
  const b = quoteBody(ARGS);
  assert.equal(b.dry, true); assert.equal(b.swapType, 'EXACT_OUTPUT'); assert.equal(b.amount, '1000000');
  assert.equal(b.originAsset, NEAR_ROW.source.asset.id); assert.equal(b.destinationAsset, NEAR_ROW.bridge.destination.asset);
  assert.equal(b.recipient, ARGS.recipient); assert.equal(b.refundTo, 'agent.near'); assert.equal(b.recipientType, 'DESTINATION_CHAIN');
  assert.equal(quoteBody({ ...ARGS, usdc: 0.25 }).amount, '250000');
  assert.ok(Date.parse(quoteBody({ ...ARGS, deadline: undefined }).deadline) > Date.now());
});

test('a body is refused by name before anything is sent', () => {
  assert.throws(() => quoteBody({ ...ARGS, refundTo: 'Not An Account' }), /refundTo/);
  assert.throws(() => quoteBody({ ...ARGS, recipient: '0x12' }), /recipient/);
  assert.throws(() => quoteBody({ ...ARGS, usdc: 0 }), /usdc/);
});

test('readQuote posts the dry body once and reads the amounts; a refusal keeps its reason', async () => {
  let seen;
  const answer = { quote: { amountIn: '1012750', minAmountIn: '1002622', amountOut: '1000000', timeEstimate: 22, withdrawFee: '2400', refundFee: '0' }, quoteRequest: { dry: true }, signature: 'ed25519:x', correlationId: 'c-1' };
  const ok = await readQuote(ARGS, { fetchImpl: async (url, init) => { seen = { url, body: JSON.parse(init.body), method: init.method }; return { ok: true, status: 200, json: async () => answer }; } });
  assert.equal(seen.url, NEAR_ROW.bridge.quote); assert.equal(seen.method, 'POST'); assert.equal(seen.body.dry, true);
  assert.deepEqual([ok.ok, ok.dry, ok.amountIn, ok.amountOut, ok.depositAddressIssued, ok.timeEstimateSeconds], [true, true, '1012750', '1000000', false, 22]);
  const no = await readQuote(ARGS, { fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ correlationId: 'c-2' }) }) });
  assert.deepEqual(no, { ok: false, reason: 'quote_refused', status: 500, correlationId: 'c-2' });
  assert.equal(summarise({}).reason, 'no_quote');
});

test('the deposit command is text for the reader: 1 yoctoNEAR, 30 Tgas, the token contract of the row', () => {
  const c = depositCommand({ depositAddress: 'abc', amountIn: '1012750', from: 'agent.near' });
  assert.ok(c.includes(NEAR_ROW.source.asset.id.replace('nep141:', '')) && c.includes('1 yoctoNEAR') && c.includes('30.0 Tgas') && c.includes('"receiver_id":"abc"'));
});
