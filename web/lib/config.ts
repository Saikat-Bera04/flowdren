import { PublicKey } from "@solana/web3.js";
import flowdrenIdl from "./idl/flowdren.json";

/** Public configuration only. Nothing secret belongs in NEXT_PUBLIC_* vars. */
export type Cluster = "devnet" | "mainnet-beta" | "localnet";

export const CLUSTER = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet") as Cluster;
export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ??
  (CLUSTER === "mainnet-beta" ? "https://api.mainnet-beta.solana.com" : CLUSTER === "localnet" ? "http://127.0.0.1:8899" : "https://api.devnet.solana.com");

export const FLOWDREN_PROGRAM_ID = new PublicKey(process.env.NEXT_PUBLIC_FLOWDREN_PROGRAM_ID ?? flowdrenIdl.address);
/** PREDICT (pm-AMM). Same ID on devnet and mainnet. */
export const PREDICT_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/** Devnet mock USDC used by PREDICT; override for other clusters. */
export const USDC_MINT = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT ?? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
export const USDC_DECIMALS = 6;

export function explorerTx(sig: string) {
  const q = CLUSTER === "mainnet-beta" ? "" : CLUSTER === "localnet" ? `?cluster=custom&customUrl=${encodeURIComponent(RPC_URL)}` : `?cluster=${CLUSTER}`;
  return `https://explorer.solana.com/tx/${sig}${q}`;
}
export function explorerAddress(addr: string) {
  const q = CLUSTER === "mainnet-beta" ? "" : CLUSTER === "localnet" ? `?cluster=custom&customUrl=${encodeURIComponent(RPC_URL)}` : `?cluster=${CLUSTER}`;
  return `https://explorer.solana.com/address/${addr}${q}`;
}
