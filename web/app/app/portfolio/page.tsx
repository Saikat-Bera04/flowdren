"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { useTx } from "../../../components/app/tx";
import { RequireTreasury } from "../../../components/app/common";
import { Addr, Badge, Empty, PageHead, Panel } from "../../../components/app/ui";
import { ixsSettle } from "../../../lib/flowdren";
import { signedUsdc, usdc, variant } from "../../../lib/format";

export default function PortfolioPage() {
  return (
    <>
      <PageHead title="Portfolio" sub="Outcome tokens held by the treasury PDA, with invested, returned and realized figures measured on-chain." />
      <RequireTreasury>
        <Positions />
      </RequireTreasury>
    </>
  );
}

function Positions() {
  const { publicKey } = useWallet();
  const { vault, snapshot: s, markets, program, refresh } = useTreasury();
  const { send, busy } = useTx();
  if (!s) return null;
  if (!s.positions.length) return <Empty>No positions yet. Executed trades appear here.</Empty>;
  return (
    <Panel title={`${s.positions.length} positions`}>
      <table className="table">
        <thead>
          <tr>
            <th>Market</th>
            <th className="num">YES held</th>
            <th className="num">NO held</th>
            <th className="num">Invested</th>
            <th className="num">Returned</th>
            <th className="num">Value</th>
            <th className="num">PnL</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {s.positions.map((p) => {
            const a = p.account;
            const m = markets.get(a.market.toBase58());
            const settled = variant(a.status) === "settled";
            const yes = s.tokenBalances[a.treasuryYes.toBase58()] ?? 0n;
            const no = s.tokenBalances[a.treasuryNo.toBase58()] ?? 0n;
            const invested = BigInt(a.usdcInvested.toString());
            const returned = BigInt(a.usdcReturned.toString());
            let value: { amount: bigint; kind: "exact" | "estimate" } | null = null;
            if (settled) value = { amount: 0n, kind: "exact" };
            else if (m?.resolved) value = { amount: m.winningSide === 1 ? yes : no, kind: "exact" }; // 1 USDC per winning token
            else if (m?.priceYes != null) value = { amount: BigInt(Math.floor(Number(yes) * m.priceYes + Number(no) * (1 - m.priceYes))), kind: "estimate" };
            const pnl = settled ? BigInt(a.realizedPnl.toString()) : value ? value.amount + returned - invested : null;
            return (
              <tr key={p.publicKey.toBase58()}>
                <td>
                  <strong>{m?.name ?? "PREDICT market"}</strong>
                  <br />
                  <Addr k={a.market} />{" "}
                  <Badge kind={settled ? "muted" : m?.resolved ? "info" : "ok"}>
                    {settled ? "settled" : m?.resolved ? `resolved ${m.winningSide === 1 ? "YES" : "NO"}` : m?.status === "awaiting-resolution" ? "awaiting resolution" : "open"}
                  </Badge>
                </td>
                <td className="num"><Addr k={a.treasuryYes} label={usdc(yes)} /></td>
                <td className="num"><Addr k={a.treasuryNo} label={usdc(no)} /></td>
                <td className="num">{usdc(invested)}</td>
                <td className="num">{usdc(returned)}</td>
                <td className="num">
                  {value ? usdc(value.amount) : "Unavailable"}
                  {value?.kind === "estimate" && <small className="est"> est.</small>}
                  {value?.kind === "exact" && !settled && <small className="est"> redeemable</small>}
                </td>
                <td className={`num ${pnl === null ? "" : pnl >= 0n ? "pos" : "neg"}`}>
                  {pnl === null ? "Unavailable" : signedUsdc(pnl)}
                  <small className="est"> {settled ? "realized" : value?.kind === "estimate" ? "unrealized est." : "on redemption"}</small>
                </td>
                <td>
                  {!settled && m?.resolved && publicKey && vault && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={async () => {
                        if (await send("Redeem position via PREDICT", await ixsSettle(program, publicKey, vault, s.state.usdcMint, m))) refresh();
                      }}
                    >
                      Redeem
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Held balances come from the treasury-owned token accounts. Open-market values are estimates from the spot price and may differ from what a sale would return. Realized PnL is fixed at settlement as USDC returned − USDC invested. Redemption is permissionless: proceeds can only flow into the treasury.
      </p>
    </Panel>
  );
}
