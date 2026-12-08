"use client";
import { useState } from "react";
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { useTx } from "../../../components/app/tx";
import { RequireTreasury } from "../../../components/app/common";
import { Addr, PageHead, Panel } from "../../../components/app/ui";
import { ixAdmin } from "../../../lib/flowdren";
import { parseUsdc, usdc } from "../../../lib/format";

export default function SettingsPage() {
  return (
    <>
      <PageHead title="Settings" sub="Governance configuration, enforced by the Flowdren program. Only the vault authority can change it." />
      <RequireTreasury>
        <Config />
      </RequireTreasury>
    </>
  );
}

const MAX_U64 = new BN("18446744073709551615");

function Config() {
  const { publicKey } = useWallet();
  const { snapshot: s, program, role, refresh } = useTreasury();
  const { send, busy } = useTx();
  const [newApprover, setNewApprover] = useState("");
  const [threshold, setThreshold] = useState("");
  const [maxTrade, setMaxTrade] = useState("");
  const [payout, setPayout] = useState("");
  if (!s) return null;
  const st = s.state;
  const approvers = st.approvers.slice(0, st.approverCount);
  const admin = async (label: string, method: Parameters<typeof ixAdmin>[2], arg: any) => {
    if (!publicKey) return;
    if (await send(label, [await ixAdmin(program, publicKey, method, arg)])) refresh();
  };
  const parseKey = (t: string) => {
    try {
      return new PublicKey(t.trim());
    } catch {
      return null;
    }
  };
  return (
    <>
      <Panel title="Governance">
        <table className="ledger">
          <tbody>
            <tr><td>Authority</td><td className="num"><Addr k={st.authority} /></td></tr>
            <tr><td>Approval threshold</td><td className="num">{st.approvalThreshold} of {st.approverCount}</td></tr>
            <tr><td>Per-trade limit</td><td className="num">{st.maxTradeAmount.eq(MAX_U64) ? "None" : `${usdc(st.maxTradeAmount)} USDC`}</td></tr>
            <tr><td>Authority unilateral limit (payouts/streams)</td><td className="num">{usdc(st.payoutThreshold)} USDC</td></tr>
            <tr><td>Configuration version</td><td className="num">v{st.configVersion}</td></tr>
          </tbody>
        </table>
        <h3>Approvers</h3>
        <ul className="rows">
          {approvers.map((a) => (
            <li key={a.toBase58()}>
              <Addr k={a} label={a.toBase58()} />
              {role.authority && (
                <button className="link" disabled={busy} onClick={() => admin("Remove approver", "removeApprover", a)}>Remove</button>
              )}
            </li>
          ))}
          {!approvers.length && <li className="muted">No approvers: trading is disabled until approvers and a threshold are set.</li>}
        </ul>
        <p className="muted small">Changing approvers or the threshold bumps the configuration version. Votes on open proposals made under the old configuration stop counting.</p>
      </Panel>
      {role.authority ? (
        <Panel title="Authority actions">
          <div className="form">
            <label>
              Add approver
              <input className="mono" value={newApprover} onChange={(e) => setNewApprover(e.target.value)} placeholder="Wallet address" />
            </label>
            <button disabled={busy || !parseKey(newApprover)} onClick={() => admin("Add approver", "addApprover", parseKey(newApprover)).then(() => setNewApprover(""))}>Add</button>
            <label>
              Approval threshold
              <input inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder={`1–${st.approverCount}`} />
            </label>
            <button disabled={busy || !/^\d+$/.test(threshold)} onClick={() => admin(`Set threshold ${threshold}`, "setApprovalThreshold", Number(threshold))}>Set</button>
            <label>
              Per-trade limit (USDC)
              <input inputMode="decimal" value={maxTrade} onChange={(e) => setMaxTrade(e.target.value)} />
            </label>
            <button disabled={busy || !parseUsdc(maxTrade)} onClick={() => admin("Set per-trade limit", "setMaxTradeAmount", parseUsdc(maxTrade))}>Set</button>
            <label>
              Authority unilateral limit (USDC)
              <input inputMode="decimal" value={payout} onChange={(e) => setPayout(e.target.value)} />
            </label>
            <button disabled={busy || !parseUsdc(payout)} onClick={() => admin("Set unilateral limit", "setPayoutThreshold", parseUsdc(payout))}>Set</button>
          </div>
          <p className="muted small">
            Trust note: the authority controls membership. For real funds the authority should itself be a multisig.
          </p>
        </Panel>
      ) : (
        <p className="muted">{publicKey ? "The connected wallet is not the authority." : "Connect the authority wallet to change settings."}</p>
      )}
    </>
  );
}
