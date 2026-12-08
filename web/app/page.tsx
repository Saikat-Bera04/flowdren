import Link from "next/link";
import "../app.css";
import "../landing.css";

const STEPS = [
  ["Deposit", "Members fund a shared USDC vault. The vault's token account is owned by a program address, so no person holds the keys."],
  ["Propose", "A member proposes a YES or NO position on a PREDICT market: amount, minimum output, voting window, rationale. The USDC is reserved on-chain immediately."],
  ["Approve", "Approvers vote on-chain, one vote each. Until the threshold is met, the program refuses to execute."],
  ["Execute", "Flowdren calls PREDICT itself, signing as the treasury. USDC goes in, outcome tokens land in treasury-owned accounts, in one atomic transaction."],
  ["Redeem", "After resolution anyone can trigger redemption. Proceeds can only flow back into the treasury, and realized PnL is recorded."],
];

const GUARANTEES = [
  "A trade cannot execute without the configured number of approvals.",
  "Wallets that are not approvers cannot vote, and nobody can vote twice.",
  "Two proposals cannot reserve the same USDC; reservations are checked against the real token balance.",
  "Per-trade limits and minimum-output protection are enforced by the program.",
  "Every movement updates an on-chain ledger that reconciles with the vault's token balance.",
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="l-top">
        <span className="brand">flowdren</span>
        <nav>
          <a href="#how">How it works</a>
          <a href="#trust">Guarantees</a>
          <Link href="/app" className="l-cta">Open app</Link>
        </nav>
      </header>
      <section className="l-hero">
        <p className="eyebrow">Programmable treasury for prediction markets · Solana</p>
        <h1>
          Govern the capital.
          <br />
          <span>Trade the outcomes.</span>
        </h1>
        <p className="lead">
          Flowdren lets a DAO or investment group manage shared USDC and take positions on PREDICT prediction markets, with every trade proposed, approved and executed on-chain. Governance is enforced by the treasury contract, not by a frontend.
        </p>
        <div className="l-actions">
          <Link href="/app" className="btn-primary">Open the treasury app</Link>
          <a href="#how" className="btn-ghost">How it works</a>
        </div>
      </section>
      <section className="l-flow" id="how">
        <h2>From proposal to redemption</h2>
        <ol>
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="l-trust" id="trust">
        <div>
          <h2>What the program guarantees</h2>
          <ul>
            {GUARANTEES.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
        <div className="l-caveats">
          <h3>What it does not</h3>
          <p>
            PREDICT markets are resolved manually by their creator, and the PREDICT program is upgradeable by its maintainers. Flowdren cannot protect against a dishonest resolver. Trade markets whose resolver you trust. The vault authority manages the approver list; for real funds, make the authority a multisig.
          </p>
          <p className="muted">Currently configured for Solana devnet with PREDICT&apos;s mock USDC. Test tokens have no value.</p>
        </div>
      </section>
      <footer className="l-foot">
        <span>Flowdren</span>
        <span>Built on Solana · Trades through PREDICT (pm-AMM)</span>
      </footer>
    </div>
  );
}
