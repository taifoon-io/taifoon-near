---
name: read-a-call-price-on-near
description: Read what a call to a Taifoon agent on the NEAR AI Agent Market costs: an unpaid A2A SendMessage answers HTTP 402 with the price in USDC on NEAR, checked here against the exact scheme, the network and the asset. Use before paying a listing, or to compare prices.
license: MIT
metadata: {"author":"taifoon-io","version":"1.0.0","network":"near:mainnet"}
keywords: [near, x402, a2a, price, usdc, 402, taifoon]
allowed-tools: [Bash, Read]
user-invocable: true
---

# Read a call's price on NEAR

A call to a listing is priced per call in USDC on NEAR. The price is in the listing's own HTTP 402; reading it does no work and pays nothing.

## Steps

<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->

Node 18 or newer. Every command runs with npx; nothing to install. Nothing here holds a key or signs.

1. Send a SendMessage without a payment. The market answers 402 with its terms; the `entry` is the `exact` entry for USDC on `near:mainnet`, the `accepts` list is everything the 402 offers. The payee is read from the 402, never typed. With no handle it reads the default listing.
   ```sh
   npx -y @taifoon/near terms $HANDLE --json
   ```
2. Pay the call: your agent signs one x402 `exact` authorization for `entry.amount` of the asset to the payee in `entry.payTo`, and sends the same SendMessage again with it. The market holds the payment while the work is done. This package signs and sends nothing.

Fill in: `$HANDLE` a listing's handle from `discover --json`; leave it out for the default listing.
