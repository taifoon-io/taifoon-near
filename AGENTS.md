# Agents: Taifoon on NEAR

Reads only. Nothing in this repo signs, sends or pays; never add code that does.

- Run the reads: `npm ci --ignore-scripts && npm run demo` (card, terms, quote, enclave). Pieces: `npm run card | terms | quote | enclave`.
- Run the tests: `npm test` (offline, fakes for every outside service).
- Layout: `src/worker` (A2A worker, signed webhook), `src/attest` (NEAR AI enclave check), `src/payin` (dry 1Click quote), `n8n` (workflow 23), `demo/near-flow.mjs`.
- Secrets come from the environment only (`NEAR_MARKET_WEBHOOK_SECRET`, `NEAR_MARKET_TOKEN`, `TAIFOON_API_KEY`, `TAIFOON_MODEL`, `NEAR_AI_API_KEY`) and only go in an Authorization header. Never write one to a file, a log or a test.
- Never publish an account of ours that holds funds or signs. Status words: guide, quoted, live; live only with an outside buyer's payment received (none yet).
- Open a pull request for every change; `npm test` must pass.
