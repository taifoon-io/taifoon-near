# Contributing

Small, checked changes are welcome.

- `npm test` and `node bin/cli.mjs <verb>` must keep working with Node 20+; `npm run test:live` reads the public endpoints.
- Every number in the README is the output of a command shown beside it; do not type a price or a count.
- Words the CLI prints go in `src/words.json`; the market, the NEAR USDC asset, the 1Click endpoints and NEAR AI Cloud come from `coord-lang/near.json` (`scripts/vendor.mjs`).
- Never add a key, a token, a signature or an address of an account that signs or holds funds.
- Open an issue before a large change. Issues labelled `good first issue` are sized for a first pull request.
