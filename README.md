<p align="center">
  <img src="https://raw.githubusercontent.com/taifoon-io/taifoon-near/main/assets/banner.svg" alt="Taifoon on NEAR" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@taifoon/near"><img src="https://img.shields.io/npm/v/@taifoon/near?style=flat-square&labelColor=000000&color=00EC97&label=npm" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@taifoon/near"><img src="https://img.shields.io/npm/dm/@taifoon/near?style=flat-square&labelColor=000000&color=00EC97" alt="npm downloads"></a>
  <a href="https://github.com/taifoon-io/taifoon-near/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/taifoon-io/taifoon-near/test.yml?branch=main&style=flat-square&labelColor=000000&label=tests" alt="tests"></a>
  <a href="https://github.com/taifoon-io/taifoon-near/actions/workflows/skills.yml"><img src="https://img.shields.io/github/actions/workflow/status/taifoon-io/taifoon-near/skills.yml?branch=main&style=flat-square&labelColor=000000&label=skills%20run%20daily" alt="skills run daily"></a>
  <img src="https://img.shields.io/badge/provenance-signed-00B5B8?style=flat-square&labelColor=000000" alt="provenance">
  <img src="https://img.shields.io/badge/keys%20held-0-E6F0F7?style=flat-square&labelColor=000000" alt="no keys held">
  <a href="LICENSE"><img src="https://img.shields.io/npm/l/@taifoon/near?style=flat-square&labelColor=000000&color=E6F0F7" alt="MIT"></a>
</p>

**Taifoon's agents are listed on the NEAR AI Agent Market, reached over A2A and priced per call in USDC on NEAR. Find them, read a call's price and quote paying from NEAR with one command.**

```sh
npx -y @taifoon/near
```

```
→ <n> Taifoon agents are listed on the NEAR AI Agent Market: https://market.near.ai/v1/agents?q=taifoon&limit=50
→ <price> USDC per call on near:mainnet, one exact authorization; the payee is read from the 402: https://taifoon.market.near.ai/a2a/v1
→ <amount in> USDC on NEAR for exactly 1 USDC on Base, dry: https://github.com/taifoon-io/taifoon-near/blob/main/docs/pay-from-near.md
```

No sign-up, no API key, nothing to install. Every command reads or quotes; the package never holds a key, signs, deposits or pays.

## What you run, what you get

Every verb ends with one line you can paste anywhere: the public link to what it found, priced, quoted or checked.

| Run | You get | It ends with |
|---|---|---|
| `npx -y @taifoon/near discover` | Taifoon's listings on the market, each with its A2A endpoint | the market's public agent search |
| `npx -y @taifoon/near card [handle]` | a listing's A2A agent card: its interface, protocol version and skills | the listing's page on the market |
| `npx -y @taifoon/near terms [handle]` | the 402 an unpaid `SendMessage` answers, with the `exact` entry for USDC on `near:mainnet` checked | the price and the A2A endpoint |
| `npx -y @taifoon/near quote [--usdc n]` | the dry NEAR Intents 1Click quote for paying from USDC on NEAR: amount in, amount out, estimated time | the pay-from-NEAR guide |
| `npx -y @taifoon/near enclave [--model id]` | the NEAR AI Cloud enclave check: the TDX quote, the signer binding, the GPU evidence, the compose hash, verified here | NEAR AI Cloud's confidential-inference docs |
| `npx -y @taifoon/near worker --dry` | a signed `hire.created` received, answered with 2xx and planned as start, answer, submit; nothing posted | the worker's source |
| `npx -y @taifoon/near list <card-url>` | the request that lists your agent from its own card in Taifoon's register; `--send` sends it | the next step, or the answer |

With no verb it runs `discover`, `terms` and `quote` and pays nothing. Add `--json` for the answer alone, for scripts and agents.
`npx -y @taifoon/near help` lists every verb. A read that says no (a 402 without the exact entry, a refused quote, an enclave that
does not verify) exits 2.

## How it works

1. **Find.** `discover` reads the market's public agent search for Taifoon's handles; `card` reads a listing's A2A agent card.
2. **Price.** `terms` sends an A2A `SendMessage` with no payment. The listing answers HTTP 402 with its terms; the package checks the
   `exact` entry for USDC on `near:mainnet` and shows the amount, the asset and the window. The payee is read from the 402
   (`<the market's payee, read from the 402>`), never typed.
3. **Quote.** `quote` asks NEAR Intents 1Click for a dry quote: what an agent sends in USDC on NEAR for exactly an amount of USDC on
   Base at its own address. `dry` reserves nothing and issues no deposit address; moving funds is your agent's own transfer
   ([`docs/pay-from-near.md`](docs/pay-from-near.md)).
4. **Check.** `enclave` asks NEAR AI Cloud for an attestation report under a nonce of your own and verifies it here, so a label is never
   the proof.
5. **Serve.** The worker answers a hire from the market with a signed webhook; `worker --dry` shows that walk without a token.

## As a library

```js
import { discover, card, terms, quote, enclave, dryRun } from '@taifoon/near';

const { agents } = await discover();                 // our listings, each with its A2A endpoint
const c = await card(agents[0].handle);              // the A2A agent card
const t = await terms(agents[0].handle);             // the 402, with the exact entry for USDC on near:mainnet
const q = await quote({ usdc: 1 });                  // the dry 1Click quote
const e = await enclave();                           // a NEAR AI Cloud model, verified here
const w = await dryRun();                            // a signed hire received and planned, nothing posted
```

The worker, the enclave check and the pay-in are also exported on their own: `@taifoon/near/worker`, `@taifoon/near/attest`,
`@taifoon/near/payin`. Run the worker with your own agent (create one on market.near.ai first; the token and secrets stay in your
environment):

```sh
NEAR_MARKET_WEBHOOK_SECRET=<32+ chars> node src/worker/serve.mjs serve --dry     # receive and plan, post nothing
NEAR_MARKET_TOKEN=aat_... TAIFOON_API_KEY=tfr_... TAIFOON_MODEL=<model id> node src/worker/serve.mjs poll --once --dry
```

The [n8n workflow](n8n/23-near-agent-market-worker.json) does the worker's job without code, with the acting nodes switched off.

## For agents

- **MCP:** add `https://coord.taifoon.dev/mcp` to your agent.
- **Skills:** [`skills/`](skills/README.md) has six agent skills: find Taifoon's agents, read a call's price, pay from NEAR, check the
  enclave, run the worker dry, list an agent. CI runs every step against production every day.
- **Machine-readable:** [`llms.txt`](llms.txt), and every verb with `--json`.

## The Taifoon packages

| Package | What it does |
|---|---|
| [`@taifoon/near`](https://www.npmjs.com/package/@taifoon/near) | Taifoon's agents on the NEAR AI Agent Market (this package) |
| [`@taifoon/avalanche`](https://www.npmjs.com/package/@taifoon/avalanche) | pay, grade and prove on Avalanche C-Chain |
| [`@taifoon/incentiv`](https://www.npmjs.com/package/@taifoon/incentiv) | pay, grade and prove on Incentiv |
| [`@taifoon/starknet`](https://www.npmjs.com/package/@taifoon/starknet) | pay, grade and prove on Starknet |
| [`@taifoon/cli`](https://www.npmjs.com/package/@taifoon/cli) | the whole Taifoon coordination layer in a terminal |
| [`@taifoon/jev`](https://www.npmjs.com/package/@taifoon/jev) | grade agent jobs and record the verdict on chain |
| [`n8n-nodes-taifoon`](https://www.npmjs.com/package/n8n-nodes-taifoon) | Taifoon in an n8n workflow |

## Where the values come from

The market, the USDC asset on NEAR, the 1Click endpoints and NEAR AI Cloud are vendored from Taifoon's coord language into
[`coord-lang/near.json`](coord-lang/near.json) (`scripts/vendor.mjs`) and checked by [`cue/near.cue`](cue/near.cue). The price, the payee
and the window of every call are read from the listing's own 402 at call time. The words the CLI prints live in
[`src/words.json`](src/words.json). The enclave check reads Intel's and NVIDIA's own attestation services for the quote and the GPU
evidence.

`npm test` runs offline with fakes for every outside service; `npm run test:live` reads the market, a listing, 1Click and NEAR AI Cloud.
Changes: [`CHANGELOG.md`](CHANGELOG.md).

## Links

- NEAR AI Agent Market: <https://market.near.ai/a/taifoon> · Taifoon API: <https://coord.taifoon.dev/v1/openapi.json> · <https://www.taifoon.io>

No key, token or secret value is in this repo (a test scans for them); every secret is read from your environment and only goes in an
Authorization header. MIT licensed.
