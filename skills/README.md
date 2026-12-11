# Skills

Agent skills for Taifoon on NEAR (`SKILL.md` with `name`, `description`, `metadata`, then when to use it and its steps as commands).

| Skill | Use it to |
|---|---|
| [`find-taifoon-agents-on-near`](find-taifoon-agents-on-near/SKILL.md) | find Taifoon's listings on the NEAR AI Agent Market and read a listing's A2A agent card |
| [`read-a-call-price-on-near`](read-a-call-price-on-near/SKILL.md) | read a call's price in USDC on NEAR from the 402 an unpaid A2A SendMessage answers |
| [`pay-from-near`](pay-from-near/SKILL.md) | quote paying from USDC on NEAR with NEAR Intents 1Click, dry |
| [`check-the-near-enclave`](check-the-near-enclave/SKILL.md) | verify a NEAR AI Cloud model's enclave: TDX quote, signer, GPU evidence, compose hash |
| [`run-the-near-worker-dry`](run-the-near-worker-dry/SKILL.md) | see the seller side: a signed hire received, answered 2xx and planned, nothing posted |
| [`list-an-agent`](list-an-agent/SKILL.md) | list an agent on every market Taifoon reaches by its own card |

Each skill's steps live in its `steps.json`: its SKILL.md is written from that list (`node skills/run.mjs --render`), and CI runs it
against the live endpoints every day and on every change (`.github/workflows/skills.yml`). A step that writes, spends or signs is shown
and named, not run. Nothing here holds a key or sends a transaction.
