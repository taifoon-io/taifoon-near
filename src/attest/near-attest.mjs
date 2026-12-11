// The enclave check of a NEAR AI Cloud model: ask the gateway for an attestation report under a nonce of our own, then verify
// it ourselves (core.mjs): the Intel TDX quote (dcap-qvl), report_data binding the signer and the nonce, the NVIDIA GPU evidence
// (NRAS) and the compose hash. Reads only: the report is a free GET, no completion is bought, nothing is written or sent.
//
//   node src/attest/near-attest.mjs [--model <NEAR model id>]
//
// With no --model it walks NEAR's own model list until one answers a report with model attestations.
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { RAIL, WORDS } from '../rail.mjs';
import { SIGNING_ALGO, attestationsOf, checkAttestation, gpuPayloadOf, nonceOf, nrasVerdictOf, signersRecord } from './core.mjs';

export const NEAR_API = RAIL.cloud.api;
export const NRAS_URL = 'https://nras.attestation.nvidia.com/v3/attest/gpu';
export const PCCS_URL = 'https://api.trustedservices.intel.com/tdx/certification/v4';
const UA = 'taifoon-near-attest';

/** the model ids NEAR lists (GET /v1/models), in its own order; [] when the list cannot be read */
export async function listedModels(fetchImpl = fetch, api = NEAR_API) {
  const r = await fetchImpl(`${api}/v1/models`, { headers: { accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(15_000) }).catch(() => null); // reason: an unreachable model list reads as no models
  const j = r?.ok ? await r.json().catch(() => null) : null; // reason: a list that is not JSON reads as no models
  return (j?.data ?? []).map((m) => m?.id).filter((id) => typeof id === 'string');
}

/** the quote port: dcap-qvl (@phala/dcap-qvl-node, loaded only here) over Intel's PCCS. Every field is read from the verified quote body,
 *  never from the report's own JSON. */
export async function verifyQuoteDcap(quoteHex, now = Date.now()) {
  const m = await import('@phala/dcap-qvl-node'); const q = m.default ?? m;
  const raw = Buffer.from(String(quoteHex).replace(/^0x/i, ''), 'hex');
  const collateral = await q.js_get_collateral(PCCS_URL, raw);
  const r = q.js_verify(raw, collateral, BigInt(Math.floor(now / 1000)));
  const td = r?.report?.TD10 ?? r?.report?.TD15 ?? {};
  return { status: typeof r?.status === 'string' ? r.status : null, verified: r?.status ? undefined : !!r?.quote?.verified, report_data: td.report_data ?? '', mr_config: td.mr_config_id ?? '',
    td_attributes: td.td_attributes ?? '', rt_mr3: td.rt_mr3 ?? '' };
}

/** the GPU port: NRAS over the attestation's own GPU evidence: true, false or null */
export async function nrasDefault(payload, fetchImpl = fetch) {
  const res = await fetchImpl(NRAS_URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) return null;
  return nrasVerdictOf(await res.json().catch(() => null)); // reason: an answer that is not JSON gives no verdict
}

/** the report request: gateway and model evidence (provider=near) under our nonce, the algorithm named, the model id asked without aliasing. Pure. */
export function reportRequestOf(venueModel, nonce, { api = NEAR_API, key, signingAddress } = {}) {
  const q = new URLSearchParams({ model: venueModel, provider: 'near', signing_algo: SIGNING_ALGO, nonce });
  if (signingAddress) q.set('signing_address', signingAddress);
  return { url: `${api}/v1/attestation/report?${q}`, headers: { accept: 'application/json', 'x-no-aliasing': 'true', 'user-agent': UA, ...(key ? { authorization: `Bearer ${key}` } : {}) } };
}

/** one model: the report under a fresh nonce, the gateway verified first, then every model candidate. Ports are passed in so tests run offline.
 *  The key is optional and only ever goes in the Authorization header. */
export async function attestModel(venueModel, { key, fetchImpl = fetch, verifyQuote = verifyQuoteDcap, nras = (p) => nrasDefault(p, fetchImpl), now = () => Date.now(), nonce = nonceOf(randomBytes(32)), signingAddress, api = NEAR_API } = {}) {
  const req = reportRequestOf(venueModel, nonce, { api, key, signingAddress });
  const res = await fetchImpl(req.url, { headers: req.headers, signal: AbortSignal.timeout(30_000) }).catch(() => ({ ok: false, status: 0 }));
  if (!res.ok) return { model: venueModel, ok: false, reason: 'report_unavailable', status: res.status || null, record: null };
  const text = await res.text();
  let report; try { report = JSON.parse(text); } catch { return { model: venueModel, ok: false, reason: 'report_not_json', record: null }; }
  const quoteOf = async (att) => { try { return await verifyQuote(att.intel_quote, now()); } catch (e) { return { status: null, verified: false, report_data: '', mr_config: '', error: String(e?.message ?? e).slice(0, 160) }; } };
  const g = report?.gateway_attestation;
  const gateway = g && typeof g === 'object'
    ? { signing_address: g.signing_address ?? null, signing_algo: g.signing_algo ?? null, ...checkAttestation(g, nonce, await quoteOf(g), null, { gpu: false }) }
    : { ok: false, signing_address: null, signing_algo: null, why: WORDS.enclave_why.no_gateway };
  const atts = attestationsOf(report);
  if (!atts.length) return { model: venueModel, ok: false, reason: 'no_model_attestation', record: null };
  const results = [];
  for (const att of atts) {
    const intel = await quoteOf(att);
    const payload = gpuPayloadOf(att);
    let gpu = null; try { gpu = payload ? await nras(payload) : null; } catch { gpu = null; }
    results.push({ signing_address: att.signing_address ?? null, signing_algo: att.signing_algo ?? null, ...checkAttestation(att, nonce, intel, gpu) });
  }
  const record = signersRecord({ model: venueModel, venue_model: venueModel, nonce, results, now: now(), evidence: text, gateway });
  return { model: venueModel, ok: record.signers.length > 0, signers: record.signers.length, refused: record.refused.length, gateway: gateway.ok, ...(gateway.ok ? {} : { reason: 'gateway_not_verified', why: gateway.why }), record };
}

/** the first model of `ids` (or the one named) whose report carries model attestations; at most `tries` reports are asked */
export async function attestFirst({ only, ids, tries = 80, deps = {} }) {
  const order = only ? [only] : (ids ?? await listedModels(deps.fetchImpl)).slice(0, 200);
  let last = { ok: false, reason: 'no_models' }; let asked = 0;
  for (const id of order) {
    if (asked >= tries) break;
    asked += 1;
    last = await attestModel(id, deps);
    if (last.record) return { ...last, asked };
  }
  return { ...last, asked };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const i = process.argv.indexOf('--model');
  const r = await attestFirst({ only: i > 0 ? process.argv[i + 1] : undefined, deps: { key: process.env.NEAR_AI_API_KEY } });
  const { record, ...rest } = r;
  console.log(JSON.stringify({ ...rest, ...(record ? { gateway: record.gateway, signers: record.signers, refused: record.refused, nonce: record.nonce, evidence_sha256: record.evidence_sha256 } : {}) }, null, 2));
  process.exit(r.ok ? 0 : 1);
}
