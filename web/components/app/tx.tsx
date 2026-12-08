"use client";
import { createContext, useCallback, useContext, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction, TransactionInstruction } from "@solana/web3.js";
import { explorerTx } from "../../lib/config";

export type TxStatus = "simulating" | "awaiting-signature" | "submitted" | "confirming" | "confirmed" | "failed";
export interface TxRecord {
  id: number;
  label: string;
  status: TxStatus;
  signature?: string;
  error?: string;
  at: number;
}

interface TxCtx {
  txs: TxRecord[];
  send: (label: string, ixs: TransactionInstruction[]) => Promise<string | null>;
  busy: boolean;
  dismiss: (id: number) => void;
}
const Ctx = createContext<TxCtx | null>(null);
let seq = 0;

/** Turns program logs into a readable reason (Anchor "Error Message: …"). */
export function explainError(e: unknown, logs?: string[] | null): string {
  const all = [...(logs ?? []), ...(((e as any)?.logs as string[]) ?? [])];
  const anchor = all.map((l) => l.match(/Error Message: (.*)$/)?.[1]).find(Boolean);
  if (anchor) return anchor;
  const custom = all.find((l) => l.includes("custom program error"));
  if (custom) return custom.replace(/^Program \w+ /, "");
  const msg = (e as any)?.message ?? String(e);
  if (/User rejected|rejected the request/i.test(msg)) return "Signature request declined in wallet.";
  return msg.length > 220 ? msg.slice(0, 220) + "…" : msg;
}

export function TxProvider({ children }: { children: React.ReactNode }) {
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  const [txs, setTxs] = useState<TxRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const update = (id: number, patch: Partial<TxRecord>) => setTxs((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const send = useCallback(
    async (label: string, ixs: TransactionInstruction[]) => {
      if (!publicKey || !signTransaction) throw new Error("Connect a wallet first.");
      const id = ++seq;
      setTxs((all) => [{ id, label, status: "simulating" as TxStatus, at: Date.now() }, ...all].slice(0, 8));
      setBusy(true);
      try {
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
        // Simulate first so program errors surface before asking for a signature.
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          update(id, { status: "failed", error: explainError(sim.value.err, sim.value.logs) });
          return null;
        }
        update(id, { status: "awaiting-signature" });
        const signed = await signTransaction(tx);
        const signature = await connection.sendRawTransaction(signed.serialize());
        update(id, { status: "submitted", signature });
        update(id, { status: "confirming" });
        const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
        if (res.value.err) {
          const info = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
          update(id, { status: "failed", error: explainError(res.value.err, info?.meta?.logMessages) });
          return null;
        }
        update(id, { status: "confirmed" });
        return signature;
      } catch (e) {
        update(id, { status: "failed", error: explainError(e) });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [connection, publicKey, signTransaction]
  );

  return <Ctx.Provider value={{ txs, send, busy, dismiss: (id) => setTxs((a) => a.filter((t) => t.id !== id)) }}>{children}</Ctx.Provider>;
}

export function useTx() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTx outside TxProvider");
  return c;
}

const LABEL: Record<TxStatus, string> = {
  simulating: "Checking…",
  "awaiting-signature": "Awaiting signature",
  submitted: "Submitted",
  confirming: "Confirming",
  confirmed: "Confirmed",
  failed: "Failed",
};

export function TxTray() {
  const { txs, dismiss } = useTx();
  if (!txs.length) return null;
  return (
    <div className="tx-tray" aria-live="polite">
      {txs.map((t) => (
        <div key={t.id} className={`tx tx-${t.status}`}>
          <div className="tx-row">
            <span className="tx-dot" />
            <strong>{t.label}</strong>
            <span className="tx-status">{LABEL[t.status]}</span>
            {(t.status === "confirmed" || t.status === "failed") && (
              <button className="link" onClick={() => dismiss(t.id)} aria-label="Dismiss">×</button>
            )}
          </div>
          {t.signature && (
            <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer" className="mono small">
              {t.signature.slice(0, 20)}… ↗
            </a>
          )}
          {t.error && <p className="tx-error">{t.error}</p>}
        </div>
      ))}
    </div>
  );
}
