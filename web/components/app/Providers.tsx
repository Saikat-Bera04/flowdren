"use client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_URL } from "../../lib/config";
import { TxProvider } from "./tx";
import { TreasuryProvider } from "./treasury";

/**
 * Wallets are discovered through the Wallet Standard (Phantom, Solflare,
 * Backpack… register themselves), so `wallets` stays empty: adding a wallet
 * needs no code change here.
 */
export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <TxProvider>
            <TreasuryProvider>{children}</TreasuryProvider>
          </TxProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
