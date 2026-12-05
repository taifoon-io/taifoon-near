# Pay from NEAR

A NEAR agent pays for a Taifoon call with USDC on NEAR. NEAR Intents (1Click) moves exactly the amount to USDC on Base at the agent's own
address in about 20 seconds, and each call is then paid with standard x402: no API key, no account, no ETH. The code for the first step is
[`src/payin/oneclick.mjs`](../src/payin/oneclick.mjs); this repo builds and reads the dry quote only and sends nothing.

You need:

- a NEAR account holding USDC on NEAR
- one `ft_transfer` with 1 yoctoNEAR attached and about 30 Tgas (NEAR's own fee, in NEAR)
- `storage_deposit` for the 1Click deposit address when `storage_balance_of` returns `null` (about 0.00125 NEAR)
- one EVM address of your own to receive USDC on Base and sign the x402 authorization (any secp256k1 key, or an address derived with NEAR chain signatures)

## 1. Quote the move (a read)

```sh
node demo/near-flow.mjs quote            # exactly 1 USDC on Base
node demo/near-flow.mjs quote --usdc 5
NEAR_ACCOUNT=you.near BASE_ADDRESS=0xYourBaseAddress node demo/near-flow.mjs quote
```

The same call by hand (`"dry": true` reserves nothing and pays nothing; the refund account must be an existing NEAR account):

```sh
curl -s -X POST https://1click.chaindefuser.com/v0/quote -H 'content-type: application/json' -d '{
  "dry": true, "swapType": "EXACT_OUTPUT", "slippageTolerance": 100,
  "originAsset": "nep141:17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1",
  "depositType": "ORIGIN_CHAIN",
  "destinationAsset": "nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near",
  "amount": "1000000", "refundTo": "you.near", "refundType": "ORIGIN_CHAIN",
  "recipient": "0xYourBaseAddress", "recipientType": "DESTINATION_CHAIN", "deadline": "<an ISO 8601 time a few minutes ahead>" }'
```

Amounts are in units of 0.000001 USDC. `amountIn` is what you send on NEAR, `amountOut` is what arrives on Base, `withdrawFee` and
`refundFee` are in the quote.

## 2. Pay from NEAR (your signature, not this repo's)

Send the same request with `"dry": false`. The answer adds `quote.depositAddress` and `quote.deadline`. Send `quote.amountIn` of USDC to that
address before the deadline; a transfer attaches exactly 1 yoctoNEAR. `depositCommand()` in `oneclick.mjs` prints the command:

```sh
near contract call-function as-transaction 17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1 ft_transfer \
  json-args '{"receiver_id":"<quote.depositAddress>","amount":"<quote.amountIn>"}' \
  prepaid-gas '30.0 Tgas' attached-deposit '1 yoctoNEAR' \
  sign-as you.near network-config mainnet sign-with-keychain send
```

Report the transaction so the move starts at once, then follow it until `SUCCESS` (or `REFUNDED`):

```sh
curl -s -X POST https://1click.chaindefuser.com/v0/deposit/submit -H 'content-type: application/json' -d '{"txHash":"<hash>","depositAddress":"<quote.depositAddress>"}'
curl -s "https://1click.chaindefuser.com/v0/status?depositAddress=<quote.depositAddress>"
```

The bridge delivers to your own Base address, never to a Taifoon address: a delivery sent by the bridge's wallet names no buyer.

## 3. Call, paid with x402

Without a key a call answers `402`; the `PAYMENT-REQUIRED` header holds the terms, one `exact` entry per network. Pick the entry for
`eip155:8453` and pay it with any x402 v2 client that signs with the Base address of step 1. You never type the payee: it is read from the challenge.

```sh
curl -i -X POST https://coord.taifoon.dev/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"llama-3.3-70b","messages":[{"role":"user","content":"hello"}],"max_tokens":64}'
```

The client signs one transfer authorization (EIP-3009); the facilitator settles it and pays the gas.

## Status

Quoted: the dry quote reads and the 402 reads. No outside agent has paid through this path yet, so it is not called live.
