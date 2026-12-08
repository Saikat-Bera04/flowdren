"use client";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { useTx } from "../../../components/app/tx";
import { RequireTreasury } from "../../../components/app/common";
import { Addr, PageHead, Panel } from "../../../components/app/ui";
import { ixDeposit, ixInitializeVault, vaultPda } from "../../../lib/flowdren";
import { USDC_MINT } from "../../../lib/config";
import { parseUsdc, usdc } from "../../../lib/format";

export default function TreasuryPage() {
  const { publicKey } = useWallet();
  const { vault, setVault, program, refresh } = useTreasury();
  const { send, busy } = useTx();
  const own = publicKey ? vaultPda(publicKey) : null;

  async function create() {
    if (!publicKey) return;
    const sig = await send("Initialize treasury", [await ixInitializeVault(program, publicKey, USDC_MINT)]);
    if (sig) {
      setVault(vaultPda(publicKey));
      await refresh();
    }
  }

  return (
    <>
      <PageHead title="Treasury" sub="Balances, accounting and deposits." />
      {publicKey && own && !vault?.equals(own) && (
        <Panel title="Your treasury">
          <p className="muted">
            Each wallet can own one Flowdren treasury at <Addr k={own} />. Collateral mint: <Addr k={USDC_MINT} />.
          </p>
          <div className="actions">
            <button onClick={() => setVault(own)}>Open it</button>
            <button className="primary" disabled={busy} onClick={create}>
              Create treasury
            </button>
          </div>
        </Panel>
      )}
      <RequireTreasury>
        <Accounting />
        <Deposit />
      </RequireTreasury>
    </>
  );
}

function Accounting() {
  const { snapshot: s } = useTreasury();
  if (!s) return null;
  const st = s.state;
  const rows: [string, string, string][] = [
    ["+", "Total deposited", usdc(st.totalDeposited)],
    ["+", "Redeemed from resolved markets", usdc(st.totalRedeemed)],
    ["+", "Received from sells", usdc(st.totalDivested)],
    ["−", "Invested in outcome tokens", usdc(st.totalInvested)],
    ["−", "Paid out (streams, payouts)", usdc(st.totalWithdrawn)],
    ["=", "Ledger balance", usdc(s.ledgerBalance)],
    ["", "Token account balance (source of truth)", usdc(s.usdcBalance)],
    ["−", "Reserved by open commitments", usdc(s.reserved)],
    ["=", "Available capital", usdc(s.available)],
  ];
  return (
    <Panel title="Accounting" action={<Addr k={st.usdcTokenAccount} label="Vault USDC account ↗" />}>
      <table className="ledger">
        <tbody>
          {rows.map(([op, label, val]) => (
            <tr key={label} className={op === "=" ? "total" : ""}>
              <td className="op">{op}</td>
              <td>{label}</td>
              <td className="num">{val}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        All figures are read from the vault account and its SPL token account. The program refuses any reservation larger than the real unreserved balance.
      </p>
    </Panel>
  );
}

function Deposit() {
  const { publicKey } = useWallet();
  const { vault, snapshot, program, refresh } = useTreasury();
  const { send, busy } = useTx();
  const [amount, setAmount] = useState("");
  const raw = parseUsdc(amount);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!publicKey || !vault || !snapshot || !raw || raw.isZero()) return;
    if (await send(`Deposit ${amount} USDC`, [await ixDeposit(program, publicKey, vault, snapshot.state.usdcMint, raw)])) {
      setAmount("");
      refresh();
    }
  }
  return (
    <Panel title="Deposit">
      <form className="form-inline" onSubmit={submit}>
        <label>
          Amount (USDC)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100.00" />
        </label>
        <button className="primary" disabled={!publicKey || busy || !raw || raw.isZero()}>
          {publicKey ? "Deposit" : "Connect wallet"}
        </button>
      </form>
      <p className="muted small">Anyone may deposit. Funds move from your USDC account to the vault PDA&apos;s token account.</p>
    </Panel>
  );
}
