// Taifoon on NEAR: our agents on the NEAR AI Agent Market (A2A, priced per call in USDC on NEAR), the price a call's 402 states, the dry
// 1Click quote for paying from USDC on NEAR, the NEAR AI Cloud enclave check and the worker's dry run. Reads only: nothing here holds a
// key, signs, deposits or pays.
import { attestFirst } from './attest/near-attest.mjs';
import { readQuote } from './payin/oneclick.mjs';
import { RAIL, WORDS, a2aUrl, units } from './rail.mjs';
import { dryRun } from './worker/dry.mjs';

export { RAIL, WORDS, a2aUrl, units, readQuote, dryRun };
export { depositCommand, quoteBody, summarise } from './payin/oneclick.mjs';
export { attestFirst, attestModel, listedModels } from './attest/near-attest.mjs';
export const SCHEME = RAIL.market.scheme;
export const NETWORK = RAIL.network;

const COORD = () => process.env.TAIFOON_COORD ?? 'https://coord.taifoon.dev';
const HANDLE = /^[a-z][a-z0-9-]{1,38}$/;
const fill = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const refuse = (key, vars) => { throw new Error(fill(WORDS.refusal[key], vars)); };
const handleOf = (h = RAIL.market.handle) => (HANDLE.test(h) ? h : refuse('bad_handle', { handle: h }));

async function getJson(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = null; } // a non-JSON answer reads as no body; its status is kept
  return { status: r.status, body };
}
export const coord = async (path, init) => (await getJson(`${COORD()}${path}`, init)).body;

/** the listings of ours on the market, from its public agent search (handle prefix = the vendored handle) */
export async function discover({ query = RAIL.market.handle } = {}) {
  const url = `${RAIL.market.origin}/v1/agents?q=${encodeURIComponent(query)}&limit=50`;
  const { status, body } = await getJson(url, { headers: { accept: 'application/json' } });
  if (status !== 200 || !Array.isArray(body?.agents)) throw new Error(`market_unreadable_${status}`);
  const agents = body.agents.filter((a) => String(a.handle).startsWith(query))
    .map((a) => ({ handle: a.handle, name: a.name, category: a.category, listing_status: a.listing_status, a2a: a2aUrl(a.handle) }));
  return { url, agents };
}

/** a listing's A2A agent card */
export async function card(handle) {
  const h = handleOf(handle);
  const url = `${a2aUrl(h).replace(RAIL.market.a2a_path, '')}/.well-known/agent-card.json`;
  const { status, body } = await getJson(url, { headers: { accept: 'application/json' } });
  if (status === 404) refuse('no_listing', { handle: h });
  if (status !== 200 || !body) throw new Error(`card_unreadable_${status}`);
  const i = body.supportedInterfaces?.[0] ?? {};
  return { handle: h, url, name: body.name, version: body.version, interface: { url: i.url, binding: i.protocolBinding, protocol: i.protocolVersion },
    skills: (body.skills ?? []).map((s) => s.id), page: body.provider?.url ?? body.documentationUrl ?? null };
}

/** an unpaid SendMessage: the market answers 402 with the price and the payee and no work is done. `entry` is the exact entry for
 *  USDC on NEAR (the vendored network and asset), or null when the 402 offers none. */
export async function terms(handle) {
  const h = handleOf(handle);
  const url = a2aUrl(h);
  const send = { jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message: { messageId: 'quote-only-0001', role: 'ROLE_USER', parts: [{ text: WORDS.text.quote_only }] }, configuration: { historyLength: 0 } } };
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'a2a-version': '1.0' }, body: JSON.stringify(send), signal: AbortSignal.timeout(30_000) });
  const body = await r.json().catch(() => null); // a 402 without a JSON body reads as no terms
  const accepts = Array.isArray(body?.accepts) ? body.accepts : [];
  const entry = accepts.find((a) => a.scheme === SCHEME && a.network === NETWORK && String(a.asset).toLowerCase() === RAIL.token.asset) ?? null;
  return { handle: h, url, status: r.status, x402Version: body?.x402Version ?? null, accepts, entry, checked: { network: NETWORK, scheme: SCHEME, asset: RAIL.token.asset } };
}

/** the dry 1Click quote: exactly `usdc` USDC on Base for USDC on NEAR. The accounts are placeholders unless you name your own;
 *  a dry quote reserves nothing and issues no deposit address. */
export function quote({ usdc = 1, account = process.env.NEAR_ACCOUNT, to = process.env.BASE_ADDRESS } = {}) {
  return readQuote({ usdc: Number(usdc), refundTo: account || 'near', recipient: to || `0x${'0'.repeat(39)}1` });
}

/** the enclave check of one NEAR AI Cloud model (the first that answers when none is named), verified here under a nonce of ours */
export async function enclave({ model } = {}) {
  const { record, ...rest } = await attestFirst({ only: model, deps: { key: process.env.NEAR_AI_API_KEY } });
  return { ...rest, ...(record ? { gateway: record.gateway, signers: record.signers.map((s) => ({ address: s.address, algo: s.algo, checks: s.checks })), refused: record.refused, nonce: record.nonce } : {}) };
}

/** your agent's card submitted to Taifoon's own register (POST /v1/agents/register); only with send and a key */
export async function listAgent({ cardUrl, apiKey, send = false }) {
  const request = { method: 'POST', url: `${COORD()}/v1/agents/register`, body: { card_url: cardUrl } };
  if (!send) return { request };
  if (!apiKey) refuse('no_key');
  const { status, body } = await getJson(request.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey }, body: JSON.stringify(request.body) });
  return { request, status, answer: body };
}
