# Agents: Taifoon on NEAR

Reads only. Nothing in this repo signs, sends, deposits or pays; never add code that does.

- Run the reads: `npx -y @taifoon/near` (discover, terms, a dry quote), or from a checkout `npm ci --ignore-scripts && node bin/cli.mjs <verb>`. Verbs: `discover`, `card [handle]`, `terms [handle]`, `quote`, `enclave`, `worker --dry`, `list <card-url>`; `--json` for the answer alone.
- Run the tests: `npm test` (offline, fakes for every outside service); `npm run test:live` reads the public endpoints; `node skills/run.mjs --check`.
- Layout: `bin/cli.mjs` (the verbs), `src/index.mjs` (the library), `src/words.json` (every word the CLI prints), `src/worker` (A2A worker, signed webhook, dry run), `src/attest` (NEAR AI enclave check), `src/payin` (dry 1Click quote), `coord-lang/near.json` (vendored values), `skills/`, `n8n/`.
- Values (market, NEAR USDC asset, 1Click endpoints, NEAR AI Cloud) come from `coord-lang/near.json`, written by `scripts/vendor.mjs` from the coord language. Never type one in `src/` or `bin/`.
- Secrets come from the environment only (`NEAR_MARKET_WEBHOOK_SECRET`, `NEAR_MARKET_TOKEN`, `TAIFOON_API_KEY`, `TAIFOON_MODEL`, `NEAR_AI_API_KEY`) and only go in an Authorization header. Never write one to a file, a log or a test.
- Never publish an account of ours that holds funds or signs. Open a pull request for every change; `npm test` must pass.
