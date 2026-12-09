// The pure half of the NEAR AI enclave check: what an attestation report of NEAR AI Cloud must show before its signing address is
// trusted as the enclave that runs a model. The checks follow NEAR's published walkthrough (github.com/nearai/nearai-cloud-verifier,
// ts/model_verifier.ts, MIT):
//   intel        the Intel TDX quote verifies (dcap-qvl) with a TCB status the policy accepts (ACCEPTED_TCB: UpToDate)
//   report_data  the quote's report_data[0..32] is the signing address, right-padded to 32 bytes (or, in TLS mode,
//                sha256(address || tls fingerprint)), and report_data[32..64] is OUR fresh 32-byte nonce
//   nvidia       the GPU evidence carries the same nonce and NVIDIA's attestation service (NRAS) answers overall result true
//   compose      mr_config_id is 0x01 || sha256(app_compose) when the report carries a compose (the code the enclave runs)
// A signer passes when every check it carries passes. Pure: the quote verifier, NRAS, the clock and the nonce are passed in.
import { createHash } from 'node:crypto';

export const NEAR_ATTEST_RULE = 'near-attest';
export const SIGNERS_SCHEMA = 'taifoon.near-attest.signers.v1';
/** a record is trusted this long after its verification (the attester runs every 5 minutes: three passes) */
export const TTL_MS = 15 * 60_000;
// The quote's TCB status must be one the policy accepts: NEAR's own example accepts UpToDate only (an OutOfDate TCB has open Intel advisories).
export const ACCEPTED_TCB = new Set(['UpToDate']);
/** the one signing algorithm we ask for on the report AND on the signature (NEAR: their defaults differ, so both name it) */
export const SIGNING_ALGO = 'ecdsa';

const hex = (s) => String(s ?? '').replace(/^0x/i, '').toLowerCase();
const isHex = (s, n) => /^[0-9a-f]*$/.test(s) && (n == null || s.length === n);
export const sha256Hex = (x) => createHash('sha256').update(x).digest('hex');

/** a fresh nonce from 32 random bytes the caller drew. Pure. */
export function nonceOf(bytes) {
  const h = Buffer.from(bytes).toString('hex');
  if (h.length !== 64) throw new Error('a nonce is 32 bytes');
  return h;
}

/** the model evidence of one report asked with provider=near: every model_attestations[] candidate (NEAR: reject a missing or empty
 *  list; verify every candidate). Pure. */
export function attestationsOf(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.model_attestations)) return [];
  return report.model_attestations.filter((a) => a && typeof a === 'object');
}

/** RTMR3 replayed from the event log (NEAR: only imr 3, in order; digest = SHA-384(event_type LE32 ‖ ":" ‖ event ‖ ":" ‖ payload), a
 *  non-empty digest must equal it; RTMR3 = SHA-384(RTMR3 ‖ digest) from 48 zero bytes), as hex; null when the log is unreadable or an
 *  event's own digest disagrees. Pure. */
export function replayRtmr3(eventLog) {
  let events = eventLog;
  if (typeof events === 'string') { try { events = JSON.parse(events); } catch { return null; } }
  if (!Array.isArray(events)) return null;
  let rt = Buffer.alloc(48);
  for (const e of events) {
    if (e?.imr !== 3) continue;
    const t = Buffer.alloc(4); t.writeUInt32LE(Number(e.event_type) >>> 0);
    const d = createHash('sha384').update(t).update(':').update(Buffer.from(String(e.event ?? ''), 'utf8')).update(':').update(Buffer.from(hex(e.event_payload ?? ''), 'hex')).digest();
    if (e.digest && hex(e.digest) !== d.toString('hex')) return null;
    rt = createHash('sha384').update(rt).update(d).digest();
  }
  return rt.toString('hex');
}

/** the signing address as 32 bytes, right-padded with zeros (an ecdsa address is its 20 bytes). Pure. */
export function paddedSigner(address, algo = 'ecdsa') {
  const b = Buffer.from(algo.toLowerCase() === 'ecdsa' ? hex(address) : String(address), 'hex');
  if (!b.length || b.length > 32) throw new Error(`signing address of ${b.length} bytes`);
  return Buffer.concat([b, Buffer.alloc(32 - b.length, 0)]);
}

/** report_data binds the signing address and embeds our nonce. Pure. */
export function reportDataChecks(att, nonce, reportDataHex) {
  const rd = hex(reportDataHex);
  if (!isHex(rd) || rd.length < 128) return { binds_address: false, embeds_nonce: false, why: 'report_data is not 64 bytes of hex' };
  const first = rd.slice(0, 64), second = rd.slice(64, 128);
  let expected;
  try {
    const algo = (att.signing_algo || 'ecdsa').toLowerCase();
    expected = att.tls_cert_fingerprint
      ? sha256Hex(Buffer.concat([Buffer.from(algo === 'ecdsa' ? hex(att.signing_address) : String(att.signing_address), 'hex'), Buffer.from(hex(att.tls_cert_fingerprint), 'hex')]))
      : paddedSigner(att.signing_address, algo).toString('hex');
  } catch (e) { return { binds_address: false, embeds_nonce: false, why: e.message }; }
  const binds_address = first === expected;
  const embeds_nonce = isHex(hex(nonce), 64) && second === hex(nonce);
  return { binds_address, embeds_nonce, ...(binds_address && embeds_nonce ? {} : { why: `${binds_address ? '' : 'report_data does not bind signing_address'}${!binds_address && !embeds_nonce ? '; ' : ''}${embeds_nonce ? '' : 'report_data does not embed our nonce'}` }) };
}

/** the app compose the enclave attests (tcb_info.app_compose, a string), or null. Pure. */
export function composeOf(att) {
  let t = att?.info?.tcb_info;
  if (typeof t === 'string') { try { t = JSON.parse(t); } catch { return null; } }
  return typeof t?.app_compose === 'string' ? t.app_compose : null;
}
/** MRCONFIGID = 0x01 ‖ sha256(app_compose as exact UTF-8) ‖ 15 zero bytes (48 bytes); null when the report carries no compose. Pure. */
export function composeCheck(att, mrConfigHex) {
  const compose = composeOf(att);
  if (compose == null) return null;
  const h = sha256Hex(Buffer.from(compose, 'utf8'));
  return { ok: hex(mrConfigHex) === `01${h}${'00'.repeat(15)}`, compose_sha256: h };
}

/** the GPU evidence carries our nonce; null when the attestation has none. Pure. */
export function gpuPayloadOf(att) {
  if (!att?.nvidia_payload) return null;
  try { return typeof att.nvidia_payload === 'string' ? JSON.parse(att.nvidia_payload) : att.nvidia_payload; } catch { return null; }
}
/** NRAS's overall verdict from its answer: [[ 'JWT', <jwt> ], …] → the JWT payload's x-nvidia-overall-att-result. Pure. */
export function nrasVerdictOf(body) {
  try {
    const jwt = Array.isArray(body) ? body[0]?.[1] : null;
    if (typeof jwt !== 'string') return null;
    const p = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
    const v = p['x-nvidia-overall-att-result'];
    return { true: true, false: false }[String(v)] ?? null;
  } catch { return null; }
}

/** one NEAR report's checks (NEAR's quote-nonce-signer reference, every step), from what the ports measured: intel = the quote
 *  verifier's { status, report_data, mr_config, td_attributes, rt_mr3 } read from the VERIFIED quote, nras = NRAS's verdict (true / false
 *  / null). `gpu`: a model candidate must carry GPU evidence that NRAS passes; the gateway report carries none. Every check must pass:
 *    intel          the quote verifies and its TCB status is accepted (ACCEPTED_TCB)
 *    debug_off      TD attributes bit 0 (debug) is clear
 *    algo           signing_algo is ecdsa and signing_address a 20-byte address
 *    report_data    [0..32] binds the signer (padded, or sha256(signer ‖ TLS fingerprint)), [32..64] is our nonce
 *    request_nonce  the report echoes our nonce
 *    compose        MRCONFIGID = 0x01 ‖ sha256(app_compose) ‖ 15 zero bytes (required: a NEAR report always measures its compose)
 *    rtmr3          the event log replays to the quote's RTMR3
 *    nvidia         (model) the GPU evidence carries our nonce and NRAS answers overall true
 *  Pure. */
export function checkAttestation(att, nonce, intel, nras, { gpu = true } = {}) {
  const checks = {};
  checks.intel = !!intel && ACCEPTED_TCB.has(intel.status);
  const attrs = Buffer.from(hex(intel?.td_attributes ?? ''), 'hex');
  checks.debug_off = attrs.length > 0 && (attrs[0] & 1) === 0;
  checks.algo = String(att?.signing_algo ?? '').toLowerCase() === SIGNING_ALGO && isHex(hex(att?.signing_address), 40);
  const rd = intel?.report_data ? reportDataChecks(att, nonce, intel.report_data) : { binds_address: false, embeds_nonce: false, why: 'no report_data from the quote' };
  checks.report_data = rd.binds_address && rd.embeds_nonce;
  checks.request_nonce = isHex(hex(nonce), 64) && hex(att?.request_nonce) === hex(nonce);
  const c = composeCheck(att, intel?.mr_config ?? '');
  checks.compose = !!c?.ok;
  const replay = replayRtmr3(att?.event_log);
  checks.rtmr3 = !!replay && !!intel?.rt_mr3 && replay === hex(intel.rt_mr3);
  const g = gpu ? gpuPayloadOf(att) : null;
  if (gpu) checks.nvidia = !!g && String(g.nonce ?? '').toLowerCase() === hex(nonce) && nras === true;
  const intelStatus = intel?.status ? ` (${intel.status})` : '';
  const why = [!checks.intel && `the TDX quote does not verify under the policy${intelStatus}`, !checks.debug_off && 'the TD runs in debug mode, or its attributes were not read',
    !checks.algo && `signing_algo ${att?.signing_algo ?? 'none'} is not ${SIGNING_ALGO} with a 20-byte address`, !checks.report_data && rd.why,
    !checks.request_nonce && 'the report does not echo our nonce', !checks.compose && (c ? 'MRCONFIGID is not 0x01 ‖ sha256(app_compose) ‖ 15 zero bytes' : 'the report carries no app_compose'),
    !checks.rtmr3 && (replay ? 'the event log does not replay to RTMR3' : 'the event log is unreadable or an event digest disagrees'),
    gpu && !checks.nvidia && (!g ? 'no GPU evidence' : String(g.nonce ?? '').toLowerCase() !== hex(nonce) ? 'the GPU evidence does not carry our nonce' : `NRAS did not answer true (${nras})`)].filter(Boolean);
  return { ok: Object.values(checks).every(Boolean), checks, ...(why.length ? { why: why.join('; ') } : {}), ...(c ? { compose_sha256: c.compose_sha256 } : {}), ...(intel?.status ? { tcb: intel.status } : {}) };
}

/** the record of one model's check: the signers that passed, when, until when, and the evidence's digest.
 *  Pure. */
export function signersRecord({ model, venue = 'near-ai', venue_model, nonce, results, now, ttlMs = TTL_MS, evidence, gateway = null }) {
  const t = new Date(now);
  // NEAR's order is the gateway first, then the model candidates; no verified gateway, no trusted model signer
  const signers = !gateway?.ok ? [] : results.filter((r) => r.ok).map((r) => ({ address: hex(r.signing_address) ? `0x${hex(r.signing_address)}` : null, algo: String(r.signing_algo).toLowerCase(), checks: r.checks, ...(r.compose_sha256 ? { compose_sha256: r.compose_sha256 } : {}) })).filter((s) => s.address);
  return {
    schema: SIGNERS_SCHEMA, rule: NEAR_ATTEST_RULE, model, venue, venue_model, nonce,
    gateway: gateway ? { ok: !!gateway.ok, address: gateway.signing_address ?? null, algo: gateway.signing_algo ?? null, ...(gateway.why ? { why: gateway.why } : {}), ...(gateway.tcb ? { tcb: gateway.tcb } : {}) } : null,
    verified_at: t.toISOString(), expires_at: new Date(t.getTime() + ttlMs).toISOString(),
    signers, refused: results.filter((r) => !r.ok).map((r) => ({ address: r.signing_address ?? null, why: r.why ?? 'failed', checks: r.checks })),
    evidence_sha256: sha256Hex(typeof evidence === 'string' ? evidence : JSON.stringify(evidence ?? null)),
  };
}

/** whether an address is a signer of a fresh record. Pure. */
/** whether an address under an algorithm is the signer of exactly one verified model report of a fresh record whose gateway verified
 *  (NEAR: compare the identity together with signing_algo; an absent or ambiguous match is unverified). Pure. */
export function trustedSigner(record, address, now, algo = SIGNING_ALGO) {
  if (!record || record.schema !== SIGNERS_SCHEMA || !(Date.parse(record.expires_at) > now) || record.gateway?.ok !== true) return false;
  const a = hex(address);
  return !!a && (record.signers ?? []).filter((s) => hex(s.address) === a && String(s.algo ?? '').toLowerCase() === String(algo).toLowerCase()).length === 1;
}
