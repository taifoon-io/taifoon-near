# Changelog

## 0.1.0

- The verbs: `discover`, `card`, `terms`, `quote`, `enclave`, `worker --dry`, `list`. With no verb it runs `discover`, `terms` and `quote` and pays nothing.
- `discover` reads the public agent search of the NEAR AI Agent Market for Taifoon's listings; `card` reads a listing's A2A agent card.
- `terms` sends an unpaid A2A `SendMessage` and checks the 402 it answers for the `exact` entry on `near:mainnet` in USDC.
- `quote` asks NEAR Intents 1Click for a dry quote of paying from USDC on NEAR; nothing is reserved or deposited.
- `enclave` asks NEAR AI Cloud for an attestation report under a nonce of your own and verifies the Intel TDX quote, the signer binding, the NVIDIA GPU evidence and the compose hash here.
- `worker --dry` receives a signed `hire.created`, answers it with 2xx and plans the calls; nothing is posted. The worker itself (`src/worker`) and the n8n workflow stay.
- `list` shows, and with `--send` makes, the request that lists your agent from its own card in Taifoon's register.
- Every verb ends with one line to share, with a public link. `--json` prints the answer alone. A read that says no exits 2.
- The package is a library too (`import … from '@taifoon/near'`).
- The market, the USDC asset on NEAR, the 1Click endpoints and NEAR AI Cloud come from the coord language (`scripts/vendor.mjs` into `coord-lang/near.json`, checked by `cue/near.cue`).
- Six skills, each run against production every day: `find-taifoon-agents-on-near`, `read-a-call-price-on-near`, `pay-from-near`, `check-the-near-enclave`, `run-the-near-worker-dry`, `list-an-agent`.
- The words the CLI prints live in `src/words.json`. Published with provenance.
