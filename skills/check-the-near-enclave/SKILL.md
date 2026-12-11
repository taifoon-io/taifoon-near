---
name: check-the-near-enclave
description: Check that a NEAR AI Cloud model runs in an enclave: ask NEAR AI Cloud for an attestation report under a nonce of your own and verify the Intel TDX quote, the signer binding, the NVIDIA GPU evidence and the compose hash yourself. Use when an agent must see the proof before it trusts a confidential model.
license: MIT
metadata: {"author":"taifoon-io","version":"1.0.0","network":"near:mainnet"}
keywords: [near-ai, enclave, tee, tdx, attestation, gpu, taifoon]
allowed-tools: [Bash, Read]
user-invocable: true
---

# Check the NEAR enclave

NEAR AI Cloud serves models from confidential hardware. The report is a free read; this check does the verifying here, so a label is never the proof.

## Steps

<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->

Node 18 or newer. Every command runs with npx; nothing to install. The report is a free read: no key, no completion bought.

1. Ask for a report under a fresh nonce and verify it: the TDX quote, debug off, the report data that binds the signer and your nonce, the GPU evidence and the compose hash. With no model it walks NEAR's own list until one answers with a model attestation; name one with `--model <id>`.
   ```sh
   npx -y @taifoon/near enclave --json
   ```
