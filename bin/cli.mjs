#!/usr/bin/env node
// taifoon-near: Taifoon's agents on the NEAR AI Agent Market from a terminal. Reads, a dry quote and a dry worker run; nothing here
// holds a key, signs, deposits or pays. Every word it prints comes from src/words.json.
import { NETWORK, RAIL, SCHEME, WORDS as W, card, discover, dryRun, enclave, listAgent, quote, terms, units } from '../src/index.mjs';

const COORD = process.env.TAIFOON_COORD ?? 'https://coord.taifoon.dev';
const BOOL = ['send', 'json', 'dry'];
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const has = (name) => argv.includes(`--${name}`);
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && !BOOL.includes(argv[i - 1].slice(2))));
const fill = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const refuse = (key, vars) => { throw new Error(fill(W.refusal[key], vars)); };
/** an entry of a 402 as a payer reads it: what to pay, in what asset, to whom, in what window */
const shown = (a) => ({ scheme: a.scheme, network: a.network, amount: a.amount, asset: a.asset, payTo: a.payTo, maxTimeoutSeconds: a.maxTimeoutSeconds });

/** each verb answers { out, last, refused? }: the JSON a script reads, the one line a person shares, and exit 2 when the read says no */
const verbs = {
  async discover() {
    const d = await discover();
    return { out: { network: NETWORK, listings: d.agents.length, agents: d.agents }, last: fill(W.last.discover, { count: d.agents.length, url: d.url }) };
  },
  async card() {
    const c = await card(pos[1]);
    return { out: c, last: fill(W.last.card, { name: c.name, protocol: c.interface.protocol, binding: c.interface.binding, url: c.interface.url, page: c.page ?? c.url }) };
  },
  async terms() {
    const t = await terms(pos[1]);
    const vars = { price: t.entry ? units(t.entry.amount) : '—', symbol: RAIL.token.symbol, network: NETWORK, scheme: SCHEME, status: t.status, url: t.url };
    return { out: { listing: t.url, status: t.status, x402Version: t.x402Version, checked: t.checked, entry: t.entry && shown(t.entry), accepts: t.accepts.map(shown) },
      refused: !t.entry, last: fill(t.entry ? W.last.terms : W.last.terms_refused, vars) };
  },
  async quote() {
    const q = await quote({ usdc: flag('usdc') ?? 1, account: flag('account') ?? process.env.NEAR_ACCOUNT, to: flag('to') ?? process.env.BASE_ADDRESS });
    return { out: q, refused: !q.ok, last: q.ok ? fill(W.last.quote, { amountIn: units(q.amountIn), amountOut: units(q.amountOut), symbol: RAIL.token.symbol, seconds: q.timeEstimateSeconds, url: W.links.pay })
      : fill(W.last.quote_refused, { reason: q.reason, status: q.status ?? '—' }) };
  },
  async enclave() {
    const e = await enclave({ model: flag('model') });
    const url = RAIL.cloud.docs;
    if (!e.ok) return { out: e, refused: true, last: fill(W.last.enclave_refused, { reason: e.reason ?? 'no_model', asked: e.asked ?? 0, url }) };
    return { out: e, last: fill(W.last.enclave, { model: e.model, tcb: e.gateway?.tcb ?? '—', gpu: e.signers.every((s) => s.checks.nvidia) ? 'true' : 'false', url }) };
  },
  async worker() {
    if (!has('dry')) refuse('no_dry');
    const r = await dryRun({ token: process.env.NEAR_MARKET_TOKEN?.trim() || null });
    return { out: r, refused: !r.ok, last: r.ok ? fill(W.last.worker, { calls: r.planned.join(', '), url: W.links.worker }) : fill(W.last.worker_refused, { reason: r.reason }) };
  },
  async list() {
    if (!pos[1]) refuse('no_card');
    const r = await listAgent({ cardUrl: pos[1], apiKey: process.env.TAIFOON_API_KEY, send: has('send') });
    return { out: r, last: r.status ? fill(W.last.list_sent, { status: r.status, url: r.request.url }) : fill(W.last.list_plan, { register: `${COORD}/v1/register` }) };
  },
};

const help = [fill(W.usage, { network: NETWORK, scheme: SCHEME }), ...Object.entries(W.verbs).map(([v, what]) => `  ${v.padEnd(52)} ${what}`), `  ${W.json}`].join('\n');

const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'demo';
if (cmd === 'help' || has('help')) { console.log(help); process.exit(0); }
if (cmd !== 'demo' && !verbs[cmd]) { console.log(help); process.exit(1); }
const json = has('json');
const names = cmd === 'demo' ? ['discover', 'terms', 'quote'] : [cmd];
if (cmd === 'demo') pos.unshift('demo');
const all = {};
for (const name of names) {
  try {
    const { out, last, refused } = await verbs[name]();
    if (refused) process.exitCode = 2;
    if (json) all[name] = out;
    else console.log(`# ${name}\n${JSON.stringify(out, null, 2)}\n${last}`);
  } catch (e) {
    process.exitCode = 1;
    if (json) all[name] = { ok: false, error: e.message };
    else console.log(`# ${name}\n${fill(W.last.failed, { verb: name, reason: e.message })}`);
  }
}
if (json) console.log(JSON.stringify(names.length === 1 ? all[names[0]] : all, null, 2));
