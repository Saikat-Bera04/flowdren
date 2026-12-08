/**
 * PREDICT (pm-AMM) market reads. Markets are decoded with PREDICT's official
 * IDL; prices use the official SDK math (`@pm-amm/sdk/math`), per the SDK docs:
 *   L_eff = L0 · √(endTs − now),  P(YES) = Φ((reserveNo − reserveYes) / L_eff)
 * Prices are marginal spot estimates: they are labelled as such in the UI and
 * never written into treasury accounting.
 */
import { BorshCoder } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { estimateSwapOutput, i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";

import pmIdl from "./idl/pm_amm.json";
import { PREDICT_PROGRAM_ID } from "./config";

const coder = new BorshCoder(pmIdl as any);
export const MARKET_SIZE = 443;

export interface PredictMarket {
  address: PublicKey;
  authority: PublicKey;
  name: string;
  collateralMint: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  vault: PublicKey;
  startTs: number;
  endTs: number;
  resolved: boolean;
  /** 0 unresolved, 1 YES, 2 NO */
  winningSide: number;
  reserveYes: number;
  reserveNo: number;
  lZero: number;
  /** Spot YES probability; null when not computable (expired / no liquidity). */
  priceYes: number | null;
  status: "open" | "awaiting-resolution" | "resolved";
}

function decode(address: PublicKey, data: Buffer, now: number): PredictMarket {
  const m: any = coder.accounts.decode("Market", data);
  const name = Buffer.from(m.name as number[]).toString("utf8").replace(/\0+$/, "");
  const endTs = Number(m.end_ts ?? m.endTs);
  const lZero = i80f48ToNumber(m.l_zero ?? m.lZero);
  const reserveYes = i80f48ToNumber(m.reserve_yes ?? m.reserveYes);
  const reserveNo = i80f48ToNumber(m.reserve_no ?? m.reserveNo);
  const resolved = !!m.resolved;
  const remaining = endTs - now;
  const lEff = lZero * Math.sqrt(Math.max(remaining, 0));
  const priceYes = !resolved && remaining > 0 && lEff > 0 ? priceFromReserves(reserveYes, reserveNo, lEff) : null;
  return {
    address,
    authority: m.authority,
    name,
    collateralMint: m.collateral_mint ?? m.collateralMint,
    yesMint: m.yes_mint ?? m.yesMint,
    noMint: m.no_mint ?? m.noMint,
    vault: m.vault,
    startTs: Number(m.start_ts ?? m.startTs),
    endTs,
    resolved,
    winningSide: Number(m.winning_side ?? m.winningSide),
    reserveYes,
    reserveNo,
    lZero,
    priceYes,
    status: resolved ? "resolved" : remaining > 0 ? "open" : "awaiting-resolution",
  };
}

/** Unresolved markets with the given collateral that have not expired. */
export async function fetchOpenMarkets(connection: Connection, collateral: PublicKey): Promise<PredictMarket[]> {
  const accounts = await connection.getProgramAccounts(PREDICT_PROGRAM_ID, {
    filters: [
      { dataSize: MARKET_SIZE },
      { memcmp: { offset: 48, bytes: collateral.toBase58() } },
      { memcmp: { offset: 312, bytes: bs58.encode([0]) } }, // resolved == false
    ],
  });
  const now = Date.now() / 1000;
  return accounts
    .map((a) => decode(a.pubkey, a.account.data as Buffer, now))
    .filter((m) => m.status === "open" && m.lZero > 0)
    .sort((a, b) => b.endTs - a.endTs); // longest-dated first: governance needs voting time
}

export async function fetchMarkets(connection: Connection, addresses: PublicKey[]): Promise<Map<string, PredictMarket>> {
  const out = new Map<string, PredictMarket>();
  if (!addresses.length) return out;
  const now = Date.now() / 1000;
  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    const infos = await connection.getMultipleAccountsInfo(chunk);
    infos.forEach((info, j) => {
      if (info && info.owner.equals(PREDICT_PROGRAM_ID) && info.data.length === MARKET_SIZE) {
        out.set(chunk[j].toBase58(), decode(chunk[j], info.data as Buffer, now));
      }
    });
  }
  return out;
}

/**
 * Off-chain quote for a USDC → outcome buy. PREDICT takes a 2% fee from the
 * USDC leg and the SDK estimate ignores it, so we quote on 0.98 × amount
 * (HACKATHON.md §6). Display + min-output sizing only.
 */
export function quoteBuy(m: PredictMarket, side: "yes" | "no", amountRaw: number): number | null {
  const remaining = m.endTs - Date.now() / 1000;
  if (remaining <= 0 || m.lZero <= 0) return null;
  const lEff = m.lZero * Math.sqrt(remaining);
  const { output } = estimateSwapOutput(m.reserveYes, m.reserveNo, lEff, amountRaw * 0.98, side);
  return Number.isFinite(output) && output > 0 ? output : null;
}
