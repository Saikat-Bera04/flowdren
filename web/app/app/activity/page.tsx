"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { RequireTreasury } from "../../../components/app/common";
import { Badge, Empty, PageHead, Panel } from "../../../components/app/ui";
import { ActivityItem, loadActivity } from "../../../lib/flowdren";
import { explorerTx } from "../../../lib/config";
import { short, usdc, variant, when } from "../../../lib/format";

export default function ActivityPage() {
  return (
    <>
      <PageHead title="Activity" sub="Recent transactions touching the vault, with Flowdren events decoded from their logs." />
      <RequireTreasury>
        <Feed />
      </RequireTreasury>
    </>
  );
}

function describe(name: string, d: any): string {
  const amt = (v: any) => usdc(v);
  switch (name) {
    case "deposited": case "Deposited": return `Deposit of ${amt(d.amount)} USDC by ${short(d.depositor)}`;
    case "tradeProposed": case "TradeProposed": return `Proposal #${d.proposalId} · ${variant(d.action)} ${variant(d.side).toUpperCase()} · ${amt(d.amount)}`;
    case "tradeVoted": case "TradeVoted": return `${short(d.approver)} ${d.approve ? "approved" : "rejected"} (${d.approvals} for / ${d.rejections} against) → ${variant(d.status)}`;
    case "tradeExecuted": case "TradeExecuted": return `Executed on PREDICT: spent ${amt(d.inputSpent)}, received ${amt(d.outputReceived)}`;
    case "tradeClosed": case "TradeClosed": return `Proposal ${variant(d.status)}, released ${amt(d.released)} USDC`;
    case "positionSettledEvent": case "PositionSettledEvent": return `Position settled: +${amt(d.usdcReceived)} USDC, realized PnL ${amt(d.realizedPnl)}`;
    case "governanceConfigChanged": case "GovernanceConfigChanged": return `Governance: ${d.approvalThreshold} of ${d.approverCount} approvers (config v${d.configVersion})`;
    case "limitsChanged": case "LimitsChanged": return `Limits: payout ${amt(d.payoutThreshold)}, per-trade ${amt(d.maxTradeAmount)}`;
    case "accountingReport": case "AccountingReport": return `Accounting check: balance ${amt(d.tokenBalance)}, ledger ${amt(d.ledgerBalance)}, ${d.reconciled ? "reconciled" : "NOT reconciled"}`;
    case "fundsPaidOut": case "FundsPaidOut": return `Paid ${amt(d.amount)} USDC to ${short(d.recipient)}`;
    case "vaultInitialized": case "VaultInitialized": return "Treasury created";
    default: return name;
  }
}

function Feed() {
  const { connection } = useConnection();
  const { vault, snapshot } = useTreasury();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!vault) return;
    loadActivity(connection, vault).then(setItems).catch((e) => setError(e.message));
  }, [connection, vault, snapshot?.fetchedAt]);
  if (error) return <Empty>Could not load activity: {error}</Empty>;
  if (!items) return <Empty>Loading transactions…</Empty>;
  if (!items.length) return <Empty>No transactions yet.</Empty>;
  return (
    <Panel title="Recent transactions">
      <ul className="feed">
        {items.map((it) => (
          <li key={it.signature}>
            <span className="muted small">{it.blockTime ? when(it.blockTime) : `slot ${it.slot}`}</span>
            <div>
              {it.err && <Badge kind="bad">failed</Badge>}
              {it.events.length ? it.events.map((e, i) => <p key={i}>{describe(e.name, e.data)}</p>) : <p className="muted">Transaction without Flowdren events</p>}
            </div>
            <a className="mono small" href={explorerTx(it.signature)} target="_blank" rel="noreferrer">{short(it.signature)} ↗</a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
