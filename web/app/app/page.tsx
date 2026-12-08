"use client";
import Link from "next/link";
import { useTreasury } from "../../components/app/treasury";
import { RequireTreasury, STATUS_KIND, isExpired, isOpen } from "../../components/app/common";
import { Badge, Empty, PageHead, Panel, Progress, Stat } from "../../components/app/ui";
import { relative, usdc, variant } from "../../lib/format";

export default function Overview() {
  return (
    <>
      <PageHead title="Overview" sub="Live state of the treasury, read from Solana." />
      <RequireTreasury>
        <OverviewBody />
      </RequireTreasury>
    </>
  );
}

function OverviewBody() {
  const { snapshot: s, markets } = useTreasury();
  if (!s) return null;
  const open = s.proposals.filter(isOpen);
  const activePositions = s.positions.filter((p) => variant(p.account.status) === "open");
  const reconciled = s.ledgerBalance <= s.usdcBalance && s.reserved <= s.usdcBalance;
  return (
    <>
      <div className="stats">
        <Stat label="USDC balance" value={usdc(s.usdcBalance)} note="Vault token account (on-chain)" />
        <Stat label="Available capital" value={usdc(s.available)} note="Balance − reserved" />
        <Stat label="Reserved" value={usdc(s.reserved)} note="Open buy proposals & payouts" />
        <Stat label="Invested" value={usdc(s.state.totalInvested)} note="Cumulative USDC spent on trades" />
      </div>
      <p className={`recon ${reconciled ? "ok" : "bad"}`}>
        {reconciled ? "✓ Reconciled" : "✗ Not reconciled"}: ledger {usdc(s.ledgerBalance)} vs token account {usdc(s.usdcBalance)} USDC
        {s.usdcBalance > s.ledgerBalance && " (difference = USDC sent directly to the vault account)"}
      </p>
      <div className="grid2">
        <Panel title={`Open proposals · ${open.length}`} action={<Link href="/app/proposals">All →</Link>}>
          {open.length === 0 ? (
            <Empty>No open proposals.</Empty>
          ) : (
            <ul className="rows">
              {open.slice(0, 6).map((p) => {
                const a = p.account;
                const m = markets.get(a.market.toBase58());
                return (
                  <li key={p.publicKey.toBase58()}>
                    <div>
                      <strong>
                        #{a.proposalId.toString()} {variant(a.action) === "buy" ? "Buy" : "Sell"} {variant(a.side).toUpperCase()}
                      </strong>
                      <small>{m?.name ?? a.market.toBase58().slice(0, 8)}</small>
                    </div>
                    <Progress value={a.approvals} max={a.requiredApprovals} />
                    <Badge kind={isExpired(p) ? "muted" : STATUS_KIND[variant(a.status)]}>{isExpired(p) ? "expired" : variant(a.status)}</Badge>
                    <small>{relative(a.expiresAt.toNumber())}</small>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title={`Active positions · ${activePositions.length}`} action={<Link href="/app/portfolio">Portfolio →</Link>}>
          {activePositions.length === 0 ? (
            <Empty>No open positions.</Empty>
          ) : (
            <ul className="rows">
              {activePositions.map((p) => {
                const a = p.account;
                const m = markets.get(a.market.toBase58());
                return (
                  <li key={p.publicKey.toBase58()}>
                    <div>
                      <strong>{m?.name ?? "Market"}</strong>
                      <small>
                        YES {usdc(s.tokenBalances[a.treasuryYes.toBase58()] ?? 0n)} · NO {usdc(s.tokenBalances[a.treasuryNo.toBase58()] ?? 0n)}
                      </small>
                    </div>
                    <span className="mono">{usdc(a.usdcInvested)} in</span>
                    <Badge kind={m?.status === "resolved" ? "info" : "ok"}>{m?.status ?? "—"}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
      <div className="stats small-stats">
        <Stat label="Deposited" value={usdc(s.state.totalDeposited)} />
        <Stat label="Redeemed" value={usdc(s.state.totalRedeemed)} />
        <Stat label="Sold before resolution" value={usdc(s.state.totalDivested)} />
        <Stat label="Approvals required" value={`${s.state.approvalThreshold} of ${s.state.approverCount}`} unit="" />
      </div>
    </>
  );
}
