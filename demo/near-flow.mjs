#!/usr/bin/env node
// Reads only. Nothing here sends, signs or pays; every verb is a GET, or a POST that asks for a quote.
//   node demo/near-flow.mjs card      the agent card of the Taifoon A2A agent on the NEAR AI Agent Market
//   node demo/near-flow.mjs terms     the 402 terms of a call (an unpaid SendMessage), and the published payees
//   node demo/near-flow.mjs quote     a dry 1Click quote: exactly 1 USDC on Base from USDC on NEAR (--usdc 2, env NEAR_ACCOUNT, BASE_ADDRESS)
//   node demo/near-flow.mjs enclave   the NEAR AI enclave check: report under our nonce, TDX quote, GPU evidence (--model <id>)
//   node demo/near-flow.mjs all
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readQuote } from '../src/payin/oneclick.mjs';
import { attestFirst } from '../src/attest/near-attest.mjs';

const TEXT = JSON.parse(readFileSync(new URL('../src/text.json', import.meta.url), 'utf8'));

export const AGENT_ORIGIN = process.env.NEAR_AGENT_ORIGIN || 'https://taifoon.market.near.ai';
const get = async (url) => { const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) }); return { status: r.status, body: await r.json().catch(() => null) }; }; // reason: a body that is not JSON reads as none, with its status kept

export async function card(origin = AGENT_ORIGIN) {
  const { status, body } = await get(`${origin}/.well-known/agent-card.json`);
  if (status !== 200 || !body) return { ok: false, status };
  return { ok: true, name: body.name, version: body.version, a2a: body.supportedInterfaces?.map((i) => ({ url: i.url, binding: i.protocolBinding, protocol: i.protocolVersion })), skills: body.skills?.map((s) => s.id), provider: body.provider, documentation: body.documentationUrl };
}

/** an unpaid SendMessage: the market answers 402 with the price and the payee, and no work is done */
export async function terms(origin = AGENT_ORIGIN) {
  const send = { jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message: { messageId: 'quote-only-0001', role: 'ROLE_USER', parts: [{ text: TEXT.quote_only }] }, configuration: { historyLength: 0 } } };
  const r = await fetch(`${origin}/a2a/v1`, { method: 'POST', headers: { 'content-type': 'application/json', 'a2a-version': '1.0' }, body: JSON.stringify(send), signal: AbortSignal.timeout(30_000) });
  const body = await r.json().catch(() => null); // reason: a 402 without a JSON body still carries its header terms
  const published = await get(`${origin}/.well-known/x402`);
  return { ok: r.status === 402, status: r.status, x402Version: body?.x402Version, accepts: body?.accepts, error: body?.error, publishedPayees: published.body?.recipients };
}

export async function quote(args = {}) {
  return readQuote({ usdc: Number(args.usdc ?? 1), refundTo: process.env.NEAR_ACCOUNT || 'near', recipient: process.env.BASE_ADDRESS || '0x0000000000000000000000000000000000000001' });
}

export async function enclave(model) {
  const r = await attestFirst({ only: model, deps: {} });
  const { record, ...rest } = r;
  return { ...rest, ...(record ? { gateway: record.gateway, signers: record.signers.map((s) => ({ address: s.address, algo: s.algo, checks: s.checks })), refused: record.refused, nonce: record.nonce } : {}) };
}

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const verbs = { card, terms, quote: () => quote({ usdc: arg('--usdc') }), enclave: () => enclave(arg('--model')) };

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const verb = process.argv[2] ?? 'all';
  const run = verb === 'all' ? Object.keys(verbs) : [verb];
  if (run.some((v) => !verbs[v])) { console.error(`verbs: ${Object.keys(verbs).join(' | ')} | all`); process.exit(2); }
  let failed = 0;
  for (const v of run) {
    const out = await verbs[v]().catch((e) => ({ ok: false, reason: 'unreachable', detail: String(e?.message ?? e).slice(0, 120) }));
    if (!out.ok) failed += 1;
    console.log(JSON.stringify({ [v]: out }, null, 2));
  }
  process.exit(failed ? 1 : 0);
}
