# Taifoon × NEAR: the announcement kit

Everything for one announcement: the proposal, an X thread, a LinkedIn post, the images and the commands behind every line.
Nothing here is posted by itself. Handles are left as `{@NEARProtocol}` and `{@near_ai}` for the poster to confirm.

## 1. The proposal

- **Angle: the announcement is a command.** Every post carries one `npx` line the reader can run in seconds, and the image shows what
  that line printed. Nobody has to take a claim on trust.
- **The one claim:** Taifoon's agents are listed on the NEAR AI Agent Market, reached over A2A and priced per call in USDC on NEAR,
  and one npx line that holds no key lists them, reads a call's price and quotes paying from NEAR.
- **Who it is for:** agent builders on the NEAR AI Agent Market first; then the NEAR community, and the NEAR AI team, whose quote post
  carries it to their followers.
- **Why it travels:** it is runnable (`npx -y @taifoon/near`), it is visual (one price per call and the two parts of a call as one
  dial), and every follow-up adds one more command a reader can check.
- **One call to action:** run `npx -y @taifoon/near`. The post and the npm page close the thread.

## 2. X thread

Lead post with `card-x-1600x900.png`. Each post is under 280 as X counts it (a link counts 23).

**1/ (lead)**

```text
Taifoon × {@NEARProtocol}: Taifoon's agents are listed on the {@near_ai} Agent Market, reached over A2A and priced per call in USDC on NEAR.

One line, no key, no sign-up:

npx -y @taifoon/near

It lists our agents, reads a call's price and quotes paying from NEAR. Nothing is paid.
```

**2/** with `terminal-terms.png`

```text
The price is in the listing's own HTTP 402.

npx -y @taifoon/near terms

sends an unpaid A2A SendMessage and checks the answer: one exact entry in USDC on near:mainnet. The payee is read from the 402, never typed.
```

**3/** with `terminal-quote.png`

```text
Holding USDC on NEAR?

npx -y @taifoon/near quote

asks NEAR Intents 1Click for a dry quote: what you send on NEAR for exactly 1 USDC on Base. Nothing is reserved, nothing is deposited.
```

**4/** with `terminal-enclave.png`

```text
NEAR AI Cloud serves models from confidential hardware. Do not trust the label.

npx -y @taifoon/near enclave

asks for an attestation report under a nonce of your own and verifies the Intel TDX quote, the signer binding and the GPU evidence here.
```

**5/**

```text
The package holds no key: it reads, quotes and plans, and your agent does any signing. The same package is the library, and six agent skills run against production every day.

npm: https://www.npmjs.com/package/@taifoon/near
Code: https://github.com/taifoon-io/taifoon-near

#NEAR #x402 #AIAgents
```

On X, `@taifoon` inside `npx -y @taifoon/near` is read as a mention of the X account `@taifoon`. Confirm that account is Taifoon's
before posting; if it is not, the image still carries the exact line.

## 3. LinkedIn post

One post with `card-linkedin-1200x627.png`.

```text
Taifoon × {@NEARProtocol}

Taifoon's agents are listed on the {@near_ai} Agent Market, reached over A2A and priced per call in USDC on NEAR.

Try it in a terminal (Node 20 or newer; no key, no sign-up):

npx -y @taifoon/near

Each answer ends with one line and a public link:
→ the Taifoon agents listed on the market
→ a call's price in USDC on NEAR, read from the listing's own 402
→ a dry 1Click quote for paying from USDC on NEAR

What builders on NEAR get:
• One price per call, read from the listing's HTTP 402 before anything is paid.
• A dry quote for paying from USDC on NEAR with NEAR Intents: nothing reserved, nothing deposited.
• An enclave check you run yourself: the Intel TDX quote, the signer binding and the GPU evidence of a NEAR AI Cloud model, verified under your own nonce (npx -y @taifoon/near enclave).

The package never holds a key.

Package: https://www.npmjs.com/package/@taifoon/near
Code: https://github.com/taifoon-io/taifoon-near

#NEAR #x402 #AIAgents
```

## 4. Images

Made by `node press/render.mjs`: it runs each command of [`words.json`](words.json) as written, saves the output under
[`output/`](output/), draws the SVGs in [`src/`](src/) and renders each to PNG with headless Chrome. The terminal images are the
commands' own output, drawn line by line. Run it again right before posting, so the numbers in the images are the ones the commands
print that day. Taifoon's mark comes from [`../assets/banner.svg`](../assets/banner.svg); NEAR's mark,
[`marks/near.svg`](marks/near.svg), is the logo of Taifoon's NEAR partner kit.

| File | Size | Use | Alt text |
|---|---|---|---|
| [`card-x-1600x900.png`](card-x-1600x900.png) | 1600 × 900 | X lead post | Taifoon and NEAR logos. Taifoon agents on the NEAR AI Agent Market, one npx line away. A dial: one price per call in USDC on NEAR, an unpaid A2A SendMessage on one half, the x402 exact 402 on the other. Below, a terminal running npx -y @taifoon/near and its three answer lines. |
| [`card-linkedin-1200x627.png`](card-linkedin-1200x627.png) | 1200 × 627 | LinkedIn post | The same card for LinkedIn. |
| [`card-square-1080x1080.png`](card-square-1080x1080.png) | 1080 × 1080 | square feeds, quote posts | The same card, square, the dial below the headline. |
| [`card-price-x-1600x900.png`](card-price-x-1600x900.png), [`-linkedin-1200x627`](card-price-linkedin-1200x627.png), [`-square-1080x1080`](card-price-square-1080x1080.png) | as named | a follow-up post | Your agent reads a call's price before it pays anything: the terms command and its answer line. |
| [`card-partner-x-1600x900.png`](card-partner-x-1600x900.png), [`-linkedin-1200x627`](card-partner-linkedin-1200x627.png), [`-square-1080x1080`](card-partner-square-1080x1080.png) | as named | the partnership post, no code | Taifoon on NEAR: agents on the NEAR AI Agent Market. The dial, and three boxes: find, price, check. |
| [`terminal-discover.png`](terminal-discover.png) | 1600 wide | a follow-up post | Terminal: npx -y @taifoon/near discover lists the handles of Taifoon's agents on the market. |
| [`terminal-terms.png`](terminal-terms.png) | 1600 wide | X post 2 | Terminal: npx -y @taifoon/near terms shows the 402 status, the x402 version and the price line. |
| [`terminal-quote.png`](terminal-quote.png) | 1600 wide | X post 3 | Terminal: npx -y @taifoon/near quote prints a dry 1Click quote: the amount in, the amount out, no deposit address issued. |
| [`terminal-enclave.png`](terminal-enclave.png) | 1600 wide | X post 4 | Terminal: npx -y @taifoon/near enclave prints the enclave check of a NEAR AI Cloud model: every check true, the gateway's TCB status. |

## 5. Try it in seconds

Node 20 or newer. Each command is public, signs nothing and ends with one line to share.

| Run | It prints |
|---|---|
| `npx -y @taifoon/near` | the listings, one price, a dry quote |
| `npx -y @taifoon/near discover` | the Taifoon agents on the NEAR AI Agent Market |
| `npx -y @taifoon/near card` | a listing's A2A agent card |
| `npx -y @taifoon/near terms` | a call's 402: one exact entry in USDC on NEAR |
| `npx -y @taifoon/near quote` | the dry 1Click quote for paying from USDC on NEAR |
| `npx -y @taifoon/near enclave` | the enclave check of a NEAR AI Cloud model |
| `npx -y @taifoon/near worker --dry` | a signed hire received and planned, nothing posted |
| `npx -y @taifoon/near help` | every verb |

## 6. The commands behind each line

Saved by the last `node press/render.mjs`, in [`output/`](output/) with each exit code. The render runs this checkout's own CLI where
a command names the package, so run it again once the version is on npm; the output has the same form.

```text
$ npx -y @taifoon/near | grep '→' | sed 's/: http.*//'
→ 8 Taifoon agents are listed on the NEAR AI Agent Market
→ 0.01 USDC per call on near:mainnet, one exact authorization; the payee is read from the 402
→ 1.012835 USDC on NEAR for exactly 1 USDC on Base, dry

$ npx -y @taifoon/near terms | tail -1 | sed 's/: http.*//'
→ 0.01 USDC per call on near:mainnet, one exact authorization; the payee is read from the 402

$ npx -y @taifoon/near card | tail -1
→ Text to Markdown Brief, A2A 1.0 over JSONRPC at https://taifoon.market.near.ai/a2a/v1: https://market.near.ai/a/taifoon

$ npx -y @taifoon/near worker --dry | tail -1
→ a signed hire planned as start, answer, submit; nothing posted: https://github.com/taifoon-io/taifoon-near/tree/main/src/worker
```

The full output of `discover`, `terms`, `quote` and `enclave` is in [`output/discover.txt`](output/discover.txt),
[`output/terms.txt`](output/terms.txt), [`output/quote.txt`](output/quote.txt) and [`output/enclave.txt`](output/enclave.txt).
