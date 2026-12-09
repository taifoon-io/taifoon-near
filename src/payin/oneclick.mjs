// The NEAR pay-in: an agent holding USDC on NEAR moves exactly the amount a call costs to USDC on Base, at its own address, with NEAR
// Intents 1Click (about 20 seconds), then pays each call with x402. This module builds and reads the DRY quote only: with `dry: true`
// nothing is reserved, no deposit address is issued and nothing is paid. It holds no key and sends nothing.
import ROW from './near-row.json' with { type: 'json' };

export const NEAR_ROW = ROW;
const UNIT = 1_000_000;

/** the body of the dry quote: exactly `usdc` USDC delivered to `recipient` on Base, paid from `refundTo`'s NEAR USDC. Pure. */
export function quoteBody({ usdc = 1, refundTo, recipient, deadline, row = ROW }) {
  if (!/^[a-z0-9._-]{2,64}$/.test(String(refundTo ?? ''))) throw new Error('refundTo: a NEAR account id');
  if (!/^0x[0-9a-fA-F]{40}$/.test(String(recipient ?? ''))) throw new Error('recipient: your own 0x address on Base');
  const amount = Math.round(Number(usdc) * UNIT);
  if (!(amount > 0)) throw new Error('usdc: a positive amount');
  return {
    dry: true, swapType: 'EXACT_OUTPUT', slippageTolerance: row.bridge.slippage_bps,
    originAsset: row.source.asset.id, depositType: 'ORIGIN_CHAIN',
    destinationAsset: row.bridge.destination.asset, amount: String(amount),
    refundTo, refundType: 'ORIGIN_CHAIN', recipient, recipientType: 'DESTINATION_CHAIN',
    deadline: deadline ?? new Date(Date.now() + 24 * 3600_000).toISOString(),
  };
}

/** what a reader needs of a quote answer; amounts are in units of 0.000001 USDC. Pure. */
export function summarise(answer) {
  const q = answer?.quote;
  if (!q) return { ok: false, reason: 'no_quote' };
  return { ok: true, dry: answer.quoteRequest?.dry === true, amountIn: q.amountIn, minAmountIn: q.minAmountIn, amountOut: q.amountOut, timeEstimateSeconds: q.timeEstimate,
    withdrawFee: q.withdrawFee, refundFee: q.refundFee, depositAddressIssued: Boolean(q.depositAddress), signed: Boolean(answer.signature), correlationId: answer.correlationId };
}

/** POST the dry quote and read it back */
export async function readQuote(args, { fetchImpl = fetch, row = ROW } = {}) {
  const body = quoteBody({ ...args, row });
  const r = await fetchImpl(row.bridge.quote, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  const answer = await r.json().catch(() => null); // reason: a quote that is not JSON is refused below
  if (!r.ok) return { ok: false, reason: 'quote_refused', status: r.status, correlationId: answer?.correlationId ?? null };
  return summarise(answer);
}

/** the NEAR CLI call that pays a LIVE quote's deposit address (printed for the reader; this repo never runs it). Pure. */
export function depositCommand({ token = ROW.source.asset.id.replace(/^nep141:/, ''), depositAddress, amountIn, from }) {
  return `near contract call-function as-transaction ${token} ft_transfer json-args '${JSON.stringify({ receiver_id: depositAddress, amount: amountIn })}' prepaid-gas '30.0 Tgas' attached-deposit '1 yoctoNEAR' sign-as ${from} network-config mainnet sign-with-keychain send`;
}
