"use client";
import { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { useTx } from "../../../components/app/tx";
import { Addr, Badge, Empty, PageHead, Panel } from "../../../components/app/ui";
import { ixCreateProposal } from "../../../lib/flowdren";
import { PredictMarket, fetchOpenMarkets, quoteBuy } from "../../../lib/predict";
import { USDC_MINT } from "../../../lib/config";
import { parseUsdc, pct, relative, usdc } from "../../../lib/format";

export default function MarketsPage() {
  const { connection } = useConnection();
  const { snapshot } = useTreasury();
  const collateral = snapshot?.state.usdcMint ?? USDC_MINT;
  const [markets, setMarkets] = useState<PredictMarket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PredictMarket | null>(null);

  useEffect(() => {
    setMarkets(null);
    fetchOpenMarkets(connection, collateral).then(setMarkets).catch((e) => setError(e.message));
  }, [connection, collateral]);

  const shown = useMemo(() => (markets ?? []).filter((m) => m.name.toLowerCase().includes(query.toLowerCase())), [markets, query]);

  return (
    <>
      <PageHead title="Prediction Markets" sub="Open PREDICT markets settled in the treasury's collateral, read directly from the PREDICT program." />
      {selected && <ProposeForm market={selected} onClose={() => setSelected(null)} />}
      <Panel
        title={markets ? `${shown.length} open markets` : "Loading markets…"}
        action={<input className="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />}
      >
        {error && <Empty>Could not load markets: {error}</Empty>}
        {markets && shown.length === 0 && <Empty>No open markets for this collateral.</Empty>}
        {shown.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th>Market</th>
                <th className="num">YES</th>
                <th className="num">NO</th>
                <th>Closes</th>
                <th>Resolver</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 200).map((m) => (
                <tr key={m.address.toBase58()}>
                  <td>
                    <strong>{m.name || "(unnamed)"}</strong>
                    <br />
                    <Addr k={m.address} />
                  </td>
                  <td className="num yes">{m.priceYes === null ? "—" : pct(m.priceYes)}</td>
                  <td className="num no">{m.priceYes === null ? "—" : pct(1 - m.priceYes)}</td>
                  <td>
                    {relative(m.endTs)}
                    {m.endTs - Date.now() / 1000 < 3600 && <><br /><Badge kind="warn">closes soon</Badge></>}
                  </td>
                  <td>
                    <Addr k={m.authority} />
                  </td>
                  <td>
                    <button onClick={() => setSelected(m)}>Propose trade</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">
          Prices are spot estimates from PREDICT&apos;s on-chain reserves (Φ((y−x)/L_eff), official SDK math). Markets resolve manually by their creator (&ldquo;resolver&rdquo;); only trade markets whose resolver you trust.
        </p>
      </Panel>
    </>
  );
}

function ProposeForm({ market, onClose }: { market: PredictMarket; onClose: () => void }) {
  const { publicKey } = useWallet();
  const { vault, snapshot, program, role, refresh } = useTreasury();
  const { send, busy } = useTx();
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("10");
  const [slippage, setSlippage] = useState("3");
  const [minOut, setMinOut] = useState("");
  const [ttlHours, setTtlHours] = useState("24");
  const [rationale, setRationale] = useState("");

  const raw = parseUsdc(amount);
  const quote = raw ? quoteBuy(market, side, raw.toNumber()) : null;
  useEffect(() => {
    if (quote) setMinOut(((quote * (1 - Number(slippage || 0) / 100)) / 1e6).toFixed(6));
  }, [quote, slippage]);

  const minRaw = parseUsdc(minOut);
  const ttl = Math.min(Math.round(Number(ttlHours) * 3600), Math.floor(market.endTs - Date.now() / 1000));
  const problems = [
    !publicKey && "Connect a wallet.",
    publicKey && snapshot && !role.member && "Only the authority or an approver can propose.",
    snapshot && snapshot.state.approvalThreshold === 0 && "Configure approvers and a threshold (Settings) before trading.",
    (!raw || raw.isZero()) && "Enter an amount.",
    raw && snapshot && BigInt(raw.toString()) > snapshot.available && "Amount exceeds available capital.",
    raw && snapshot && raw.gt(snapshot.state.maxTradeAmount) && "Amount exceeds the per-trade limit.",
    (!minRaw || minRaw.isZero()) && "Set a minimum output.",
    ttl < 60 && "Proposal window must be at least 60 s and before market close.",
    rationale.length > 200 && "Rationale is limited to 200 bytes.",
  ].filter(Boolean) as string[];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problems.length || !publicKey || !vault || !snapshot || !raw || !minRaw) return;
    const ix = await ixCreateProposal(program, publicKey, vault, snapshot.state.proposalCount, market.address, {
      action: "buy",
      side,
      amount: raw,
      minOutput: minRaw,
      ttlSeconds: ttl,
      rationale,
    });
    if (await send(`Propose: buy ${side.toUpperCase()} for ${amount} USDC`, [ix])) {
      await refresh();
      onClose();
    }
  }

  return (
    <Panel title="Propose a trade" action={<button className="link" onClick={onClose}>Close</button>}>
      <p>
        <strong>{market.name}</strong> <Badge kind="info">{market.priceYes === null ? "—" : `YES ${pct(market.priceYes)}`}</Badge>
      </p>
      <form className="form" onSubmit={submit}>
        <div className="seg">
          <button type="button" className={side === "yes" ? "on yes" : ""} onClick={() => setSide("yes")}>YES</button>
          <button type="button" className={side === "no" ? "on no" : ""} onClick={() => setSide("no")}>NO</button>
        </div>
        <label>
          Amount (USDC, incl. PREDICT&apos;s 2% fee)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>
          Slippage tolerance (%)
          <input inputMode="decimal" value={slippage} onChange={(e) => setSlippage(e.target.value)} />
        </label>
        <label>
          Minimum {side.toUpperCase()} tokens (enforced on-chain)
          <input inputMode="decimal" value={minOut} onChange={(e) => setMinOut(e.target.value)} />
          <small>Quote now: {quote ? `${usdc(Math.floor(quote))} ${side.toUpperCase()}` : "unavailable"} (estimate; the price may move before approval)</small>
        </label>
        <label>
          Voting window (hours)
          <input inputMode="decimal" value={ttlHours} onChange={(e) => setTtlHours(e.target.value)} />
        </label>
        <label className="wide">
          Rationale (stored on-chain)
          <textarea value={rationale} maxLength={200} onChange={(e) => setRationale(e.target.value)} />
        </label>
        {problems.length > 0 && <ul className="problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <button className="primary" disabled={busy || problems.length > 0}>
          Submit proposal (reserves {amount || 0} USDC)
        </button>
      </form>
    </Panel>
  );
}

