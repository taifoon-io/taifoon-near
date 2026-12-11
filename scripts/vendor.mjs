#!/usr/bin/env node
// Writes coord-lang/near.json from the coord language's generated exports. That file is the only place this repo gets its market,
// its NEAR USDC asset, its 1Click endpoints and its NEAR AI Cloud origin from; nothing in src/ or bin/ types one.
//   COORD_GEN=<coord checkout>/lang/gen node scripts/vendor.mjs          write the file
//   COORD_GEN=<coord checkout>/lang/gen node scripts/vendor.mjs --check  fail when the committed file differs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'coord-lang', 'near.json');
const GEN = process.env.COORD_GEN;
if (!GEN) { process.stderr.write('vendor: set COORD_GEN to the lang/gen folder of a coord checkout\n'); process.exit(2); }
const J = (f) => JSON.parse(readFileSync(join(GEN, f), 'utf8'));
const must = (v, what) => { if (v == null || v === '') throw new Error(`vendor: the coord language has no ${what}`); return v; };
const urlIn = (s, what) => must(/https:\/\/[^\s?{]+/.exec(String(s ?? ''))?.[0], what);

const payIn = J('pay-in.json');
const venues = J('venues-registry.json').venues;
const settle = J('settle-rule.json');
const gateway = J('inference-gateway.json');
const row = (id) => must((payIn.rows ?? []).find((r) => r.id === id), `pay-in row ${id}`);
const near = row('near');
const market = row('near-agent-market');
const venue = must(venues['near-agent-market'], 'venue near-agent-market');
if (!(venue.chains ?? []).includes(market.source.network)) throw new Error('vendor: the venue row and the pay-in row name different networks');

// the market's own door: https://<handle>.<market host>/<a2a path>
const door = new URL(must(market.door?.url, 'near-agent-market door url'));
const [handle, ...hostRest] = door.hostname.split('.');
const asset = must(market.source.asset.id, 'near-agent-market asset');
if (asset !== near.source.asset.id) throw new Error('vendor: the two NEAR rows name different USDC assets');

const dest = must(near.bridge.quote.body.destinationAsset, '1Click destination asset');
const destNet = must(near.door?.network, 'near door network');
const token = must(settle.pay_tokens?.[destNet], `settle-rule pay token on ${destNet}`);
if (token.symbol !== market.source.asset.symbol) throw new Error('vendor: the decimals are read from a token of another symbol');
const docs = must((venues['near-ai']?.outlet?.sources ?? []).find((u) => u.startsWith('https://docs.near.ai/cloud/')), 'NEAR AI Cloud docs source');
const api = new Set((gateway.deployments ?? []).filter((d) => d.provider === 'near-ai').map((d) => d.api_base));
if (api.size !== 1) throw new Error('vendor: the NEAR AI Cloud api_base is not one row');

const doc = {
  generated_from: 'coord lang/gen: pay-in.json rows near and near-agent-market, venues-registry.json near-agent-market and near-ai, settle-rule.json pay_tokens (decimals of the same USDC), inference-gateway.json near-ai deployments, by scripts/vendor.mjs; never edit by hand',
  network: market.source.network,
  market: { id: venue.id, origin: `https://${hostRest.join('.')}`, handle, a2a_path: door.pathname, scheme: market.door.scheme, x402_version: Number(/x402Version (\d+)/.exec(market.proven?.how ?? '')?.[1] ?? 2) },
  token: { symbol: market.source.asset.symbol, asset: asset.replace(/^nep141:/, ''), intents_id: asset, decimals: token.decimals },
  pay_in: {
    by: near.bridge.name,
    quote: must(near.bridge.quote.url, '1Click quote url'),
    submit: urlIn(near.bridge.submit, '1Click submit url'),
    status: urlIn(near.bridge.status, '1Click status url'),
    destination: { network: destNet, symbol: token.symbol, asset: dest },
    slippage_bps: must(near.bridge.quote.body.slippageTolerance, '1Click slippage'),
  },
  cloud: { api: [...api][0].replace(/\/v1$/, ''), docs: docs.replace(/\.md$/, '') },
};
const text = `${JSON.stringify(doc, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== text) { process.stderr.write('vendor: coord-lang/near.json differs from the coord language (node scripts/vendor.mjs)\n'); process.exit(1); }
  process.stdout.write('vendor: coord-lang/near.json is current\n');
} else { writeFileSync(OUT, text); process.stdout.write(`vendor: wrote ${OUT}\n`); }
