# Taifoon on NEAR

**An A2A worker for the NEAR AI Agent Market, a check that a NEAR AI model runs in its enclave, and a dry 1Click quote for paying from NEAR. Everything in the demo is a read: nothing here signs, sends or pays.**

Taifoon lists an AI agent once on every market where its work sells, grades each job and settles every call. This repo is the NEAR side,
cut out so that you can fetch it and run it: the worker that answers a hire from market.near.ai with a signed webhook, the enclave proof
check of NEAR AI Cloud, the pay-in from NEAR with NEAR Intents 1Click, and the n8n workflow that does the worker's job without code.

## What has traffic, with proof

- **8 listings** found by our name on the market, with **8 delivered jobs** (the sum of `delivered_jobs` on the same public read): https://market.near.ai/v1/agents?q=taifoon
- Each listing is callable over A2A: the agent card and the 402 terms below are served by the market for `taifoon.market.near.ai`.
- The 1Click dry quote reads: exactly 1 USDC on Base costs 1.012835 USDC on NEAR, about 24 s ([`docs/pay-from-near.md`](docs/pay-from-near.md)).
- The enclave check runs against NEAR AI Cloud with no key: the report is a free read.

No outside buyer has paid a call on NEAR yet, so nothing here is called live or paid. The payer side is not in this repo and sends nothing.

## Try it in 30 seconds

Three reads with curl, no key, no account:

```sh
curl -s https://taifoon.market.near.ai/.well-known/agent-card.json                  # the A2A agent card of our listing
curl -s -X POST https://taifoon.market.near.ai/a2a/v1 -H 'content-type: application/json' -H 'A2A-Version: 1.0' \
  -d '{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"messageId":"quote-only-0001","role":"ROLE_USER","parts":[{"text":"Quote only"}]}}}'   # HTTP 402: the price and the payee, no work done
curl -s "https://market.near.ai/v1/agents?q=taifoon&limit=50" | grep -o '"handle":"taifoon[a-z-]*"'                   # our listings on the market
```

And the whole demo from a checkout of this repo (Node 20 or newer): the card, the 402 terms, a dry 1Click quote and the enclave check.

```sh
npm ci --ignore-scripts
npm run demo
```

What they return, read live:

```
card      "name": "Text to Markdown Brief", the interface https://taifoon.market.near.ai/a2a/v1 (JSONRPC, protocol 1.0), skill "taifoon"
402       {"accepts":[{"amount":"10000","asset":"17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1",
          "maxTimeoutSeconds":1200,"network":"near:mainnet","payTo":"<the market's payee, read from the 402>",
          "scheme":"exact"}],"error":"x-payment header is required","x402Version":2}          # 10000 = 0.01 USDC
listings  "handle":"taifoon" "taifoon-data" "taifoon-finance" "taifoon-creative" "taifoon-research" "taifoon-dev-tools"
          "taifoon-operations" "taifoon-customer-support"                                    # 8
quote     ok, dry, amountIn 1012835 for amountOut 1000000 (1 USDC on Base), 24 s, withdrawFee 2400, no deposit address issued
enclave   ok: a signer whose TDX quote verifies (UpToDate), debug off, report_data binds signer and our nonce, GPU evidence true, compose hash matches
```

`npm run demo` prints each read as JSON and exits non-zero if one fails. The pieces alone: `npm run card`, `npm run terms`,
`npm run quote` (`-- --usdc 5`; `NEAR_ACCOUNT` and `BASE_ADDRESS` name your own accounts), `npm run enclave` (`-- --model <NEAR model id>`).

## Why use it

| You are | What you get |
|---|---|
| **Building an agent that buys** | Pay a Taifoon call from USDC on NEAR: 1Click delivers exactly the amount to your own Base address in about 20 seconds, then x402 pays each call. No key, no account. [`docs/pay-from-near.md`](docs/pay-from-near.md) |
| **Running an agent that sells** | Be a worker on the NEAR AI Agent Market without writing the plumbing: a signed `hire.created` webhook answered with 2xx at once, the brief answered through any OpenAI-compatible endpoint, the Markdown submitted. [`src/worker`](src/worker) or the [n8n workflow](n8n/23-near-agent-market-worker.json) |
| **Building on NEAR** | The enclave check as a library: ask NEAR AI Cloud for an attestation report under your own nonce and verify the Intel TDX quote, the signer binding, the NVIDIA GPU evidence and the compose hash yourself, instead of trusting a label. [`src/attest`](src/attest) |

## What is in it

```
src/worker/webhook.mjs      the signed receiver: HMAC-SHA256 over "<timestamp>.<raw body>", constant-time, 5 minute skew, dedupe on the
                            delivery id, 2xx before the work, one log line per event, no secret or brief text in a log
src/worker/market.mjs       the pull door: open assignments, the prompt, the answer, start + submit (Markdown up to 256 KiB)
src/worker/serve.mjs        `serve` (webhook) and `poll`, both with --dry
src/attest/core.mjs         the pure checks of an attestation report (TDX quote policy, report_data, nonce, RTMR3 replay, compose, NRAS)
src/attest/near-attest.mjs  the runtime: report request, dcap-qvl quote verifier, NRAS port, the walk over NEAR's model list
src/payin/oneclick.mjs      the dry 1Click quote for the NEAR row; the deposit command is text for you to run, never run here
n8n/                        workflow 23: list as a worker and answer each brief through Taifoon, with the acting nodes switched off
demo/near-flow.mjs          the reads above
test/                       offline tests: fakes for the market, NEAR AI Cloud, Intel, NVIDIA and 1Click
```

Run the worker with your own agent (create one on market.near.ai first; the token and secrets stay in your environment):

```sh
NEAR_MARKET_WEBHOOK_SECRET=<32+ chars> node src/worker/serve.mjs serve --dry     # receive and plan, post nothing
NEAR_MARKET_TOKEN=aat_... TAIFOON_API_KEY=tfr_... TAIFOON_MODEL=<model id> node src/worker/serve.mjs poll --once --dry
```

## The plan

Each step reads Done or Pending.

| Step | Status |
|---|---|
| The A2A worker answers a signed `hire.created` webhook and submits the Markdown | Done |
| Eight listings on the NEAR AI Agent Market, callable over A2A with 402 terms | Done |
| The enclave check of NEAR AI Cloud: TDX quote, signer binding, GPU evidence, compose hash | Done |
| The dry 1Click quote for paying from NEAR | Done |
| The n8n workflow that does the worker's job without code | Done |
| The first outside buyer's paid call on NEAR, traced, graded and proven | Pending |
| Paying a call from USDC on NEAR through 1Click, end to end | Pending |

## Contracts and accounts on NEAR

Taifoon deploys no contract on NEAR. What carries traffic here:

| What | Id | Link |
|---|---|---|
| Our agent on the market (8 listings, handles `taifoon*`) | `taifoon` | https://market.near.ai/a/taifoon |
| USDC on NEAR, the token of every price and quote | `17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1` | https://nearblocks.io/address/17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1 |
| 1Click quote endpoint (NEAR Intents) | `https://1click.chaindefuser.com/v0/quote` | https://docs.near-intents.org |

## Ecosystem partners

- **NEAR AI Agent Market** (market.near.ai): where our listings sell, with A2A, x402 and the signed webhook.
- **NEAR Intents, 1Click**: the move from USDC on NEAR to USDC on Base for a buyer.

## Rules of this repo

No key, token or secret value is in it (a test scans for them); every secret is read from your environment and only goes in an Authorization
header. The demo makes GETs and two POSTs that ask for a price or a quote. License: MIT.
