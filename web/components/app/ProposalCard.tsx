"use client";
import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "./treasury";
import { useTx } from "./tx";
import { Addr, Badge, Progress } from "./ui";
import { STATUS_KIND, isExpired, isOpen } from "./common";
import { Proposal, Vote, ixCloseProposal, ixVote, ixsExecute, loadVotes } from "../../lib/flowdren";
import { relative, usdc, variant, when } from "../../lib/format";

export default function ProposalCard({ p }: { p: Proposal }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { vault, snapshot, markets, program, role, refresh } = useTreasury();
  const { send, busy } = useTx();
  const [votes, setVotes] = useState<Vote[] | null>(null);
  const a = p.account;
  const m = markets.get(a.market.toBase58());
  const status = variant(a.status);
  const expired = isOpen(p) && isExpired(p);
  const stale = snapshot && a.configVersion !== snapshot.state.configVersion && isOpen(p);
  const isBuy = variant(a.action) === "buy";
  const side = variant(a.side).toUpperCase();
  const myVote = votes?.find((v) => publicKey && v.account.approver.equals(publicKey));

  useEffect(() => {
    loadVotes(connection, p.publicKey).then(setVotes).catch(() => setVotes([]));
  }, [connection, p.publicKey, a.approvals, a.rejections]);

  async function run(label: string, build: () => Promise<any>) {
    const ixs = await build();
    if (await send(label, Array.isArray(ixs) ? ixs : [ixs])) await refresh();
  }

  const canVote = role.approver && status === "pending" && !expired && !stale && !myVote;
  const canExecute = role.member && status === "approved" && !expired && !stale && m;
  const canCancel = isOpen(p) && publicKey && (a.proposer.equals(publicKey) || role.authority);

  return (
    <article className="proposal">
      <header>
        <div>
          <span className="pid">#{a.proposalId.toString()}</span>
          <strong>
            {isBuy ? "Buy" : "Sell"} <span className={side === "YES" ? "yes" : "no"}>{side}</span> · {m?.name ?? "PREDICT market"}
          </strong>
        </div>
        <Badge kind={expired ? "muted" : STATUS_KIND[status]}>{expired ? "expired (unreleased)" : status}</Badge>
      </header>
      <dl>
        <div><dt>{isBuy ? "Spend" : "Sell"}</dt><dd>{usdc(a.amount)} {isBuy ? "USDC" : side}</dd></div>
        <div><dt>Min. output</dt><dd>{usdc(a.minOutput)} {isBuy ? side : "USDC"}</dd></div>
        <div><dt>Approvals</dt><dd><Progress value={a.approvals} max={a.requiredApprovals} /> {a.rejections > 0 && <small>· {a.rejections} reject</small>}</dd></div>
        <div><dt>{isOpen(p) ? "Expires" : "Expired/at"}</dt><dd title={when(a.expiresAt.toNumber())}>{relative(a.expiresAt.toNumber())}</dd></div>
        <div><dt>Proposer</dt><dd><Addr k={a.proposer} /></dd></div>
        <div><dt>Market</dt><dd><Addr k={a.market} /></dd></div>
      </dl>
      {a.rationale && <p className="rationale">&ldquo;{a.rationale}&rdquo;</p>}
      {status === "executed" && (
        <p className="ok small">
          Executed {when(a.executedAt.toNumber())}: spent {usdc(a.inputSpent)} {isBuy ? "USDC" : side}, received {usdc(a.outputReceived)} {isBuy ? side : "USDC"} (measured on-chain).
        </p>
      )}
      {stale && <p className="warn small">Approvers or threshold changed after this proposal was created, so its votes no longer count. Cancel it and propose again.</p>}
      {votes && votes.length > 0 && (
        <p className="votes small">
          {votes.map((v) => (
            <span key={v.publicKey.toBase58()} className={v.account.approve ? "yes" : "no"}>
              {v.account.approve ? "✓" : "✗"} <Addr k={v.account.approver} />
            </span>
          ))}
        </p>
      )}
      <div className="actions">
        {canVote && vault && publicKey && (
          <>
            <button className="primary" disabled={busy} onClick={() => run(`Approve #${a.proposalId}`, () => ixVote(program, publicKey, vault, p.publicKey, true))}>Approve</button>
            <button disabled={busy} onClick={() => run(`Reject #${a.proposalId}`, () => ixVote(program, publicKey, vault, p.publicKey, false))}>Reject</button>
          </>
        )}
        {myVote && <small className="muted">You voted {myVote.account.approve ? "to approve" : "to reject"}.</small>}
        {canExecute && vault && publicKey && snapshot && m && (
          <button className="primary" disabled={busy} onClick={() => run(`Execute #${a.proposalId} via PREDICT`, () => ixsExecute(program, publicKey, vault, snapshot.state.usdcMint, p.publicKey, m))}>
            Execute trade
          </button>
        )}
        {canCancel && vault && publicKey && !expired && (
          <button className="link" disabled={busy} onClick={() => run(`Cancel #${a.proposalId}`, () => ixCloseProposal(program, publicKey, vault, p.publicKey, "cancel"))}>Cancel</button>
        )}
        {expired && vault && publicKey && (
          <button disabled={busy} onClick={() => run(`Release expired #${a.proposalId}`, () => ixCloseProposal(program, publicKey, vault, p.publicKey, "expire"))}>Release reserved funds</button>
        )}
      </div>
    </article>
  );
}
