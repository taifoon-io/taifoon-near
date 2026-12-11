// The NEAR rows of the coord language (market, USDC asset, 1Click endpoints, NEAR AI Cloud), vendored by scripts/vendor.mjs.
// Nothing in src/ or bin/ types one of these values.
import { readFileSync } from 'node:fs';

export const RAIL = JSON.parse(readFileSync(new URL('../coord-lang/near.json', import.meta.url), 'utf8'));
export const WORDS = JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8'));
/** the A2A endpoint of one listing: https://<handle>.<market host><a2a path> */
export const a2aUrl = (handle = RAIL.market.handle) => `https://${handle}.${new URL(RAIL.market.origin).host}${RAIL.market.a2a_path}`;
/** USDC units as a decimal amount, trailing zeros cut */
export function units(n) {
  const d = RAIL.token.decimals; const s = String(n).padStart(d + 1, '0');
  return `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, '') || '0';
}
