"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { TreasurySnapshot, findMemberVaults, getProgram, isApprover, isMember, loadTreasury, vaultPda } from "../../lib/flowdren";
import { PredictMarket, fetchMarkets } from "../../lib/predict";
import { CLUSTER } from "../../lib/config";

interface TreasuryCtx {
  vault: PublicKey | null;
  setVault: (v: PublicKey | null) => void;
  snapshot: TreasurySnapshot | null;
  /** PREDICT markets referenced by this treasury's proposals and positions. */
  markets: Map<string, PredictMarket>;
  loading: boolean;
  error: string | null;
  notFound: boolean;
  refresh: () => Promise<void>;
  memberVaults: PublicKey[];
  role: { member: boolean; approver: boolean; authority: boolean };
  program: ReturnType<typeof getProgram>;
  networkOk: boolean | null;
}

const Ctx = createContext<TreasuryCtx | null>(null);
const STORAGE = "flowdren.vault";

// Genesis hashes, used to confirm the RPC really serves the configured cluster.
const GENESIS: Record<string, string> = {
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
};

export function TreasuryProvider({ children }: { children: React.ReactNode }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const program = useMemo(() => getProgram(connection), [connection]);
  const [vault, setVaultState] = useState<PublicKey | null>(null);
  const [snapshot, setSnapshot] = useState<TreasurySnapshot | null>(null);
  const [markets, setMarkets] = useState<Map<string, PredictMarket>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [memberVaults, setMemberVaults] = useState<PublicKey[]>([]);
  const [networkOk, setNetworkOk] = useState<boolean | null>(null);

  const setVault = useCallback((v: PublicKey | null) => {
    setVaultState(v);
    if (v) localStorage.setItem(STORAGE, v.toBase58());
    else localStorage.removeItem(STORAGE);
  }, []);

  // Initial selection: ?vault=… then last used.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("vault") ?? localStorage.getItem(STORAGE);
    try {
      if (q) setVaultState(new PublicKey(q));
    } catch {
      /* ignore malformed */
    }
    connection
      .getGenesisHash()
      .then((h) => setNetworkOk(GENESIS[CLUSTER] ? h === GENESIS[CLUSTER] : true))
      .catch(() => setNetworkOk(false));
  }, [connection]);

  // Treasuries the connected wallet belongs to.
  useEffect(() => {
    if (!publicKey) return setMemberVaults([]);
    findMemberVaults(connection, publicKey)
      .then((vs) => {
        setMemberVaults(vs);
        setVaultState((cur) => cur ?? vs[0] ?? null);
      })
      .catch(() => setMemberVaults([]));
  }, [connection, publicKey]);

  const refresh = useCallback(async () => {
    if (!vault) {
      setSnapshot(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const snap = await loadTreasury(connection, vault);
      setNotFound(!snap);
      setSnapshot(snap);
      if (snap) {
        const keys = new Map<string, PublicKey>();
        snap.proposals.forEach((p) => keys.set(p.account.market.toBase58(), p.account.market));
        snap.positions.forEach((p) => keys.set(p.account.market.toBase58(), p.account.market));
        setMarkets(await fetchMarkets(connection, [...keys.values()]));
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [connection, vault]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, [refresh]);

  const role = useMemo(() => {
    const s = snapshot?.state;
    if (!s || !publicKey) return { member: false, approver: false, authority: false };
    return { member: isMember(s, publicKey), approver: isApprover(s, publicKey), authority: s.authority.equals(publicKey) };
  }, [snapshot, publicKey]);

  return (
    <Ctx.Provider value={{ vault, setVault, snapshot, markets, loading, error, notFound, refresh, memberVaults, role, program, networkOk }}>
      {children}
    </Ctx.Provider>
  );
}

export function useTreasury() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTreasury outside TreasuryProvider");
  return c;
}

export { vaultPda };
