"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useTreasury } from "./treasury";
import { Empty } from "./ui";
import { Proposal } from "../../lib/flowdren";
import { variant } from "../../lib/format";

/** Renders children only when a treasury is loaded. */
export function RequireTreasury({ children }: { children: React.ReactNode }) {
  const { vault, snapshot, loading, error, notFound } = useTreasury();
  const { publicKey } = useWallet();
  if (error) return <Empty>Could not load treasury: {error}</Empty>;
  if (!vault)
    return (
      <div className="onboard">
        <h2>No treasury selected</h2>
        <p>Paste a Flowdren vault address in the sidebar{publicKey ? ", or create one on the Treasury page." : ", or connect a wallet that belongs to one."}</p>
        {!publicKey && <WalletMultiButton />}
      </div>
    );
  if (notFound) return <Empty>No Flowdren treasury exists at this address. Check the address and network.</Empty>;
  if (!snapshot) return <Empty>{loading ? "Loading on-chain state…" : "…"}</Empty>;
  return <>{children}</>;
}

export function isOpen(p: Proposal) {
  const s = variant(p.account.status);
  return s === "pending" || s === "approved";
}
export function isExpired(p: Proposal) {
  return p.account.expiresAt.toNumber() <= Date.now() / 1000;
}
export const STATUS_KIND: Record<string, string> = {
  pending: "warn",
  approved: "info",
  executed: "ok",
  rejected: "bad",
  cancelled: "muted",
  expired: "muted",
};
