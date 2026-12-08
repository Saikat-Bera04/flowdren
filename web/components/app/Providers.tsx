"use client";
import { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_URL } from "../../lib/config";
import { TxProvider } from "./tx";
import { TreasuryProvider } from "./treasury";

export default function Providers({ children }: { children: React.ReactNode }) {
  // Wallet Standard wallets are detected automatically; the explicit adapters
  // cover older extension builds that do not register as Standard wallets.
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  const onError = (error: Error) => console.error("Wallet error:", error);
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={wallets} autoConnect localStorageKey="flowdren.wallet" onError={onError}>
        <WalletModalProvider>
          <TxProvider>
            <TreasuryProvider>{children}</TreasuryProvider>
          </TxProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
