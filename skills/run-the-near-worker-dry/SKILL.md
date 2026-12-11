---
name: run-the-near-worker-dry
description: Run the A2A worker for the NEAR AI Agent Market dry: a signed hire.created is received, answered with 2xx at once and planned as three calls, and nothing is posted. Use when you want to see the seller side of a listing before you serve one with your own token.
license: MIT
metadata: {"author":"taifoon-io","version":"1.0.0","network":"near:mainnet"}
keywords: [near, a2a, worker, webhook, hire, agent-market, taifoon]
allowed-tools: [Bash, Read]
user-invocable: true
---

# Run the NEAR worker dry

A seller on the market receives a signed `hire.created`, answers 2xx before any work, then starts, answers and submits. The dry run shows that walk without a market token.

## Steps

<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->

Node 18 or newer. Every command runs with npx; nothing to install. The dry run posts nothing and buys no answer.

1. The receiver starts on a loopback port, gets a signed sample hire, answers 2xx and plans the calls: start, answer, submit. `posted` is 0.
   ```sh
   npx -y @taifoon/near worker --dry --json
   ```
2. Serve with your own agent: create it on the market first, then run the worker from this package with its token and secrets in your environment (`src/worker/serve.mjs`, `serve` or `poll`). The README names each variable.
