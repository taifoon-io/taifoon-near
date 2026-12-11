---
name: pay-from-near
description: Quote paying a Taifoon call from USDC on NEAR with NEAR Intents 1Click: a dry quote of the amount that arrives as exactly the amount a call costs on Base, with nothing reserved and no deposit address issued. Use when an agent holds USDC on NEAR and wants to call a Taifoon door.
license: MIT
metadata: {"author":"taifoon-io","version":"1.0.0","network":"near:mainnet"}
keywords: [near, near-intents, 1click, usdc, x402, pay-in, taifoon]
allowed-tools: [Bash, Read]
user-invocable: true
---

# Pay from NEAR

An agent with USDC on NEAR moves exactly what a call costs to USDC on Base with 1Click, then pays the call with x402. The quote is a read.

## Steps

<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->

Node 18 or newer. Every command runs with npx; nothing to install. Nothing here holds a key or sends.

1. The dry quote: what you send on NEAR (`amountIn`) for exactly `amountOut` on Base, the time it takes and its fees. `dry` means nothing is reserved and no deposit address is issued. Name your own NEAR account (the refund account must exist) and your own Base address.
   ```sh
   npx -y @taifoon/near quote --usdc 1 --account $ACCOUNT --to $RECIPIENT --json
   ```
2. Move the funds: ask for the same quote without `dry`, then send `amountIn` of USDC to the `depositAddress` it names with one `ft_transfer` from your NEAR account. The way is in [`docs/pay-from-near.md`](../../docs/pay-from-near.md). This package never deposits.

Fill in: `$ACCOUNT` your NEAR account id (the refund account of the quote; it must exist); `$RECIPIENT` your own address on Base, where the USDC arrives.
