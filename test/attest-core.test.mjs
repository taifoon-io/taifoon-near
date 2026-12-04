// The pure checks of a NEAR AI attestation, on synthetic fixtures: a real Intel quote cannot be forged, so the quote
// verifier is a port and its answer is the fixture here; attest.test.mjs drives the pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { attestationsOf, checkAttestation, composeCheck, nonceOf, nrasVerdictOf, paddedSigner, replayRtmr3, reportDataChecks, signersRecord, trustedSigner, TTL_MS } from '../src/attest/core.mjs';

const ADDR = '0x' + 'ab'.repeat(20);
const NONCE = nonceOf(Buffer.alloc(32, 7));
const COMPOSE = JSON.stringify({ docker_compose_file: 'services: {vllm: {image: "vllm@sha256:' + 'c'.repeat(64) + '"}}' });
const sha = (s) => createHash('sha256').update(s).digest('hex');
// the event log of a dstack CVM (imr 3 = the app's measurements; others are ignored by the replay) and the RTMR3 it replays to
const sha384 = (...parts) => { const h = createHash('sha384'); for (const x of parts) h.update(x); return h.digest(); };
const ev = (event, payload, imr = 3, event_type = 134217729) => { const t = Buffer.alloc(4); t.writeUInt32LE(event_type); return { imr, event_type, event, event_payload: payload, digest: sha384(t, ':', event, ':', Buffer.from(payload, 'hex')).toString('hex') }; };
export const EVENT_LOG = [ev('boot', '00', 0), ev('app-id', 'aa'.repeat(20)), ev('compose-hash', sha(COMPOSE)), ev('instance-id', 'bb'.repeat(20))];
const RTMR3 = EVENT_LOG.filter((e) => e.imr === 3).reduce((rt, e) => sha384(rt, Buffer.from(e.digest, 'hex')), Buffer.alloc(48)).toString('hex');
export const fixtureAttestation = (o = {}) => ({ signing_address: ADDR, signing_algo: 'ecdsa', request_nonce: NONCE, intel_quote: 'dead', event_log: JSON.stringify(EVENT_LOG), nvidia_payload: JSON.stringify({ nonce: NONCE, evidence_list: [] }), info: { tcb_info: JSON.stringify({ app_compose: COMPOSE }) }, ...o });
export const fixtureIntel = (o = {}) => ({ status: 'UpToDate', report_data: paddedSigner(ADDR).toString('hex') + NONCE, mr_config: '01' + sha(COMPOSE) + '00'.repeat(15), td_attributes: '0000001000000000', rt_mr3: RTMR3, ...o });
export const GATEWAY = { ok: true, signing_address: '0x' + '99'.repeat(20), signing_algo: 'ecdsa' };
const jwt = (p) => `e30.${Buffer.from(JSON.stringify(p)).toString('base64url')}.sig`;

test('report_data binds the padded signing address and embeds our nonce; anything else fails', () => {
  assert.deepEqual(reportDataChecks(fixtureAttestation(), NONCE, fixtureIntel().report_data), { binds_address: true, embeds_nonce: true });
  const other = nonceOf(Buffer.alloc(32, 9));
  assert.equal(reportDataChecks(fixtureAttestation(), other, fixtureIntel().report_data).embeds_nonce, false); // a replayed report
  assert.equal(reportDataChecks(fixtureAttestation({ signing_address: '0x' + 'cd'.repeat(20) }), NONCE, fixtureIntel().report_data).binds_address, false);
  assert.equal(reportDataChecks(fixtureAttestation(), NONCE, 'abcd').binds_address, false);
  // TLS mode: report_data[0..32] = sha256(address ‖ fingerprint)
  const fp = 'ee'.repeat(32);
  const rd = sha(Buffer.concat([Buffer.from('ab'.repeat(20), 'hex'), Buffer.from(fp, 'hex')])) + NONCE;
  assert.equal(reportDataChecks(fixtureAttestation({ tls_cert_fingerprint: fp }), NONCE, rd).binds_address, true);
});

test('the compose hash, the NRAS verdict and the attestations of a report', () => {
  assert.equal(composeCheck(fixtureAttestation(), fixtureIntel().mr_config).ok, true);
  assert.equal(composeCheck(fixtureAttestation(), '01' + 'f'.repeat(64)).ok, false);
  assert.equal(composeCheck(fixtureAttestation({ info: {} }), ''), null);
  assert.equal(nrasVerdictOf([['JWT', jwt({ 'x-nvidia-overall-att-result': true })]]), true);
  assert.equal(nrasVerdictOf([['JWT', jwt({ 'x-nvidia-overall-att-result': false })]]), false);
  assert.equal(nrasVerdictOf({ error: 'x' }), null);
  assert.equal(attestationsOf({ model_attestations: [fixtureAttestation(), null] }).length, 1);
  assert.equal(attestationsOf({ gateway_attestation: {} }).length, 0);
  assert.equal(attestationsOf(fixtureAttestation()).length, 0); // NEAR: a missing model_attestations[] is a refusal, never the report itself
  assert.equal(composeCheck(fixtureAttestation(), '01' + sha(COMPOSE)).ok, false); // MRCONFIGID is the whole 48 bytes, padding included
  assert.throws(() => nonceOf(Buffer.alloc(31)));
});

test('RTMR3 replays from the imr 3 events only; a tampered event or an event digest that disagrees does not replay', () => {
  assert.equal(replayRtmr3(JSON.stringify(EVENT_LOG)), fixtureIntel().rt_mr3);
  assert.equal(replayRtmr3(EVENT_LOG), fixtureIntel().rt_mr3);
  const tampered = EVENT_LOG.map((e) => (e.event === 'compose-hash' ? { ...e, event_payload: 'ff'.repeat(32), digest: '' } : e));
  assert.notEqual(replayRtmr3(tampered), fixtureIntel().rt_mr3);
  assert.equal(replayRtmr3(EVENT_LOG.map((e) => (e.event === 'app-id' ? { ...e, event_payload: 'cc'.repeat(20) } : e))), null);
  assert.equal(replayRtmr3('not json'), null); assert.equal(replayRtmr3(undefined), null);
  assert.equal(replayRtmr3([]), '00'.repeat(48));
});

test('a signer passes only when every step of NEAR\'s handshake passes; the record holds the passed signers, fresh for TTL_MS', () => {
  const ok = checkAttestation(fixtureAttestation(), NONCE, fixtureIntel(), true);
  assert.equal(ok.ok, true, ok.why);
  assert.deepEqual(ok.checks, { intel: true, debug_off: true, algo: true, report_data: true, request_nonce: true, compose: true, rtmr3: true, nvidia: true });
  assert.equal(ok.tcb, 'UpToDate');
  for (const [why, r] of [
    ['OutOfDate TCB (NEAR\'s policy accepts UpToDate only)', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ status: 'OutOfDate' }), true)],
    ['revoked quote', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ status: 'Revoked' }), true)],
    ['debug TD', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ td_attributes: '0100001000000000' }), true)],
    ['TD attributes unread', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ td_attributes: '' }), true)],
    ['ed25519 signer', checkAttestation(fixtureAttestation({ signing_algo: 'ed25519' }), NONCE, fixtureIntel(), true)],
    ['request_nonce echo', checkAttestation(fixtureAttestation({ request_nonce: '00'.repeat(32) }), NONCE, fixtureIntel(), true)],
    ['no request_nonce', checkAttestation(fixtureAttestation({ request_nonce: undefined }), NONCE, fixtureIntel(), true)],
    ['no compose', checkAttestation(fixtureAttestation({ info: {} }), NONCE, fixtureIntel(), true)],
    ['compose', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ mr_config: '01' + '0'.repeat(64) + '00'.repeat(15) }), true)],
    ['RTMR3', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel({ rt_mr3: '11'.repeat(48) }), true)],
    ['no event log', checkAttestation(fixtureAttestation({ event_log: undefined }), NONCE, fixtureIntel({ rt_mr3: '' }), true)],
    ['NRAS false', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel(), false)],
    ['NRAS unread', checkAttestation(fixtureAttestation(), NONCE, fixtureIntel(), null)],
    ['no GPU evidence', checkAttestation(fixtureAttestation({ nvidia_payload: undefined }), NONCE, fixtureIntel(), true)],
    ['GPU nonce', checkAttestation(fixtureAttestation({ nvidia_payload: JSON.stringify({ nonce: '00'.repeat(32) }) }), NONCE, fixtureIntel(), true)],
    ['no quote answer', checkAttestation(fixtureAttestation(), NONCE, null, true)],
  ]) { assert.equal(r.ok, false, why); assert.ok(r.why, why); }
  // the gateway carries no GPU: its checks are the same minus nvidia
  const gw = checkAttestation(fixtureAttestation({ nvidia_payload: undefined }), NONCE, fixtureIntel(), null, { gpu: false });
  assert.equal(gw.ok, true, gw.why); assert.equal('nvidia' in gw.checks, false);
  const now = Date.parse('2026-10-27T12:00:00Z');
  const results = [{ signing_address: ADDR, signing_algo: 'ecdsa', ...ok }, { signing_address: '0x' + '11'.repeat(20), signing_algo: 'ecdsa', ...checkAttestation(fixtureAttestation(), NONCE, fixtureIntel(), false) }];
  const rec = signersRecord({ model: 'qwen3.8-27b', venue_model: 'Qwen/Qwen3.8-27B', nonce: NONCE, now, evidence: '{"r":1}', results, gateway: GATEWAY });
  assert.equal(rec.signers.length, 1); assert.equal(rec.refused.length, 1); assert.equal(rec.expires_at, new Date(now + TTL_MS).toISOString());
  assert.equal(rec.gateway.ok, true); assert.equal(rec.signers[0].algo, 'ecdsa');
  assert.equal(trustedSigner(rec, ADDR.toUpperCase().replace('0X', '0x'), now + 60_000), true);
  assert.equal(trustedSigner(rec, ADDR, now + 60_000, 'ed25519'), false); // the identity is compared together with the algorithm
  assert.equal(trustedSigner(rec, ADDR, now + TTL_MS + 1), false); // stale
  assert.equal(trustedSigner(rec, '0x' + '11'.repeat(20), now), false); // refused
  // no verified gateway → no trusted model signer, even when the model report passes
  const noGw = signersRecord({ model: 'm', venue_model: 'M', nonce: NONCE, now, evidence: '{}', results, gateway: { ok: false, why: 'x' } });
  assert.equal(noGw.signers.length, 0); assert.equal(trustedSigner(noGw, ADDR, now), false);
  assert.equal(trustedSigner({ ...rec, gateway: null }, ADDR, now), false);
  // ambiguous: two verified reports under one signer is not "exactly one"
  assert.equal(trustedSigner({ ...rec, signers: [rec.signers[0], rec.signers[0]] }, ADDR, now), false);
});
