import BN from "bn.js";

type Num = BN | bigint | number | string;
const toBig = (v: Num) => (typeof v === "bigint" ? v : BigInt(v.toString()));

/** Raw 6-decimal amount → "1,234.56". */
export function usdc(v: Num, digits = 2) {
  const n = Number(toBig(v)) / 1e6;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function signedUsdc(v: Num) {
  const b = toBig(v);
  return (b > 0n ? "+" : b < 0n ? "−" : "") + usdc(b < 0n ? -b : b);
}
/** Human string → raw base units (6 dp). Returns null when invalid. */
export function parseUsdc(s: string): BN | null {
  if (!/^\d+(\.\d{0,6})?$/.test(s.trim())) return null;
  const [i, f = ""] = s.trim().split(".");
  return new BN(i + f.padEnd(6, "0"));
}
export const short = (k: { toString(): string } | string) => {
  const s = k.toString();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
};
export function pct(p: number) {
  return `${(p * 100).toFixed(1)}%`;
}
export function when(ts: number) {
  return new Date(ts * 1000).toLocaleString();
}
export function relative(ts: number, now = Date.now() / 1000) {
  const d = Math.round(ts - now);
  const a = Math.abs(d);
  const s = a < 90 ? `${a}s` : a < 5400 ? `${Math.round(a / 60)}m` : a < 172800 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86400)}d`;
  return d >= 0 ? `in ${s}` : `${s} ago`;
}
/** Anchor enums decode as `{ variant: {} }`. */
export const variant = (e: object) => Object.keys(e)[0];
