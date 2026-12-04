// One attester check with the report, the quote verifier and NRAS as fakes: nothing leaves the process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attestModel, attestFirst, listedModels, reportRequestOf } from '../src/attest/near-attest.mjs';
import { paddedSigner } from '../src/attest/core.mjs';
import { fixtureAttestation, fixtureIntel } from './attest-core.test.mjs';

const ADDR = '0x' + 'ab'.repeat(20);
const GW = '0x' + '99'.repeat(20);
const MODEL = 'org/Model-A';

/** a fake NEAR: answers the report under whatever nonce it was asked with, echoing it into the gateway's and the model's evidence
 *  like the enclaves do (the gateway carries no GPU evidence) */
function fakeNear({ status = 200, body, gateway = true } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    if (String(url).endsWith('/v1/models')) { const j = { data: [{ id: 'org/No-Report' }, { id: MODEL }] }; return { ok: true, status: 200, json: async () => j }; }
    const q = new URL(url).searchParams;
    if (q.get('model') === 'org/No-Report') return { ok: false, status: 400, text: async () => '{}' };
    const nonce = q.get('nonce');
    const b = body ?? {
      ...(gateway ? { gateway_attestation: fixtureAttestation({ signing_address: GW, intel_quote: 'gw', request_nonce: nonce, nvidia_payload: undefined }) } : {}),
      model_attestations: [fixtureAttestation({ request_nonce: nonce, nvidia_payload: JSON.stringify({ nonce }) })],
    };
    return { ok: status === 200, status, text: async () => JSON.stringify(b), json: async () => b };
  };
  return { calls, fetchImpl };
}
const quoteFor = (nonce) => async (quote) => fixtureIntel({ report_data: paddedSigner(quote === 'gw' ? GW : ADDR).toString('hex') + nonce });

test('the report is asked under our nonce, verified, and the passed signers become the record', async () => {
  const nonce = 'aa'.repeat(32);
  const n = fakeNear();
  const r = await attestModel(MODEL, { fetchImpl: n.fetchImpl, verifyQuote: quoteFor(nonce), nras: async () => true, nonce, now: () => Date.parse('2026-12-04T12:00:00Z') });
  assert.equal(r.ok, true, JSON.stringify(r.record?.refused));
  assert.match(n.calls[0].url, /\/v1\/attestation\/report\?model=org%2FModel-A&provider=near&signing_algo=ecdsa&nonce=a{64}$/);
  assert.equal(n.calls[0].headers['x-no-aliasing'], 'true');
  assert.equal(n.calls[0].headers.authorization, undefined, 'a report is a free read: no key is sent unless one is given');
  assert.equal(r.gateway, true); assert.equal(r.record.gateway.address, GW);
  assert.equal(r.record.signers[0].address, ADDR); assert.equal(r.record.signers[0].algo, 'ecdsa'); assert.match(r.record.evidence_sha256, /^[0-9a-f]{64}$/);
});

test('a replayed report, a missing gateway, a bad gateway and an unavailable report are all refused by reason', async () => {
  const nonce = 'aa'.repeat(32);
  const stale = await attestModel(MODEL, { fetchImpl: fakeNear().fetchImpl, verifyQuote: quoteFor('bb'.repeat(32)), nras: async () => true, nonce });
  assert.equal(stale.ok, false); assert.match(stale.record.refused[0].why, /nonce/);
  const third = await attestModel(MODEL, { fetchImpl: fakeNear({ body: { gateway_attestation: {}, model_attestations: [] } }).fetchImpl, nonce });
  assert.equal(third.reason, 'no_model_attestation'); assert.equal(third.record, null);
  const noGw = await attestModel(MODEL, { fetchImpl: fakeNear({ gateway: false }).fetchImpl, verifyQuote: quoteFor(nonce), nras: async () => true, nonce });
  assert.equal(noGw.ok, false); assert.equal(noGw.record.signers.length, 0); assert.equal(noGw.reason, 'gateway_not_verified');
  const badGw = await attestModel(MODEL, { fetchImpl: fakeNear().fetchImpl, verifyQuote: async (q) => (q === 'gw' ? fixtureIntel({ status: 'OutOfDate' }) : quoteFor(nonce)(q)), nras: async () => true, nonce });
  assert.equal(badGw.ok, false); assert.equal(badGw.record.gateway.tcb, 'OutOfDate');
  const down = await attestModel(MODEL, { fetchImpl: fakeNear({ status: 401 }).fetchImpl, nonce });
  assert.equal(down.reason, 'report_unavailable'); assert.equal(down.status, 401);
  const gpuNo = await attestModel(MODEL, { fetchImpl: fakeNear().fetchImpl, verifyQuote: quoteFor(nonce), nras: async () => false, nonce });
  assert.equal(gpuNo.ok, false);
});

test('attestFirst walks the listed models until one carries a report', async () => {
  const nonce = 'cc'.repeat(32);
  const n = fakeNear();
  const r = await attestFirst({ deps: { fetchImpl: n.fetchImpl, verifyQuote: quoteFor(nonce), nras: async () => true, nonce } });
  assert.equal(r.ok, true); assert.equal(r.model, MODEL); assert.equal(r.asked, 2);
  assert.deepEqual(await listedModels(n.fetchImpl), ['org/No-Report', MODEL]);
  assert.equal((await attestFirst({ only: 'org/No-Report', deps: { fetchImpl: n.fetchImpl } })).ok, false);
});

test('reportRequestOf names the algorithm and carries the key only in the Authorization header', () => {
  const r = reportRequestOf('a/b', 'ff'.repeat(32), { key: 'k-test' });
  assert.equal(r.headers.authorization, 'Bearer k-test'); assert.ok(!r.url.includes('k-test'));
  assert.equal(new URL(r.url).searchParams.get('signing_algo'), 'ecdsa');
});
