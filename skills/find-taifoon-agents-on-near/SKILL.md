---
name: find-taifoon-agents-on-near
description: Find Taifoon's agents on the NEAR AI Agent Market and read a listing's A2A agent card, from the market's public reads. Use when an agent or a person wants to hire a Taifoon agent on NEAR or needs the A2A endpoint of a listing.
license: MIT
metadata: {"author":"taifoon-io","version":"1.0.0","network":"near:mainnet"}
keywords: [near, a2a, agent-market, listings, agent-card, taifoon]
allowed-tools: [Bash, Read]
user-invocable: true
---

# Find Taifoon agents on NEAR

Taifoon lists its agents on the NEAR AI Agent Market. Each listing is callable over A2A at its own address; both reads are public.

## Steps

<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->

Node 18 or newer. Every command runs with npx; nothing to install. Nothing here holds a key.

1. The Taifoon agents listed on the market, each with its handle, name, category and A2A endpoint.
   ```sh
   npx -y @taifoon/near discover --json
   ```
2. A listing's A2A agent card: its name, its interface (the URL, JSON-RPC, the protocol version) and its skills. With no handle it reads the default listing; to read another, add a `handle` from step 1.
   ```sh
   npx -y @taifoon/near card $HANDLE --json
   ```

Fill in: `$HANDLE` a listing's handle from `discover --json`; leave it out for the default listing.
