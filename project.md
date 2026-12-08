# Flowdren: project overview

**Flowdren** is programmable treasury governance for Solana prediction markets. Members of a shared USDC treasury propose positions on PREDICT (pm-AMM) markets. Approvers vote on-chain. The Flowdren Anchor program then executes approved trades by CPI, signing as the treasury PDA. Outcome tokens stay in treasury-owned accounts, and resolved positions are redeemed back into the treasury. Accounting reconciles with real token balances.

The original payroll features (bounded streams, approval-gated one-time payouts) are kept, with their accounting fixed.

> **Status:** The protocol is implemented and tested (55 tests against the real PREDICT bytecode). The web app reads live devnet data. Flowdren is not yet deployed to devnet (no devnet SOL). See README.md and READINESS.md.

## Tech stack

| Layer | Technology |
|---|---|
| On-chain | Rust, Anchor 0.31.1, built for sbpf v0 |
| Integration | PREDICT `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, called by hand-built CPI (it uses Anchor 1.0) |
| Tests | TypeScript, Mocha/Chai, LiteSVM 0.8, with PREDICT and Metaplex bytecode dumped from devnet |
| Web | Next.js 16 (App Router), React 19, `@coral-xyz/anchor`, Solana wallet adapter (Wallet Standard), `@pm-amm/sdk/math` |

## File map

```text
flowdren/
├── Anchor.toml · Cargo.toml · package.json · tsconfig.json
├── README.md                       Product, architecture, quick start, deployment
├── PREDICT_INTEGRATION_AUDIT.md    Phase 1 audit: PREDICT facts, CPI feasibility, evidence
├── READINESS.md                    Blocker resolutions, verification, remaining work
├── COMMANDS.md                     Toolchain, commands, troubleshooting
├── programs/flowdren/src/
│   ├── lib.rs                      Instruction entry points
│   ├── constants.rs                Seeds, limits, PREDICT program ID
│   ├── errors.rs · events.rs
│   ├── state/                      Vault, TradeProposal, TradeApproval, MarketPosition, Stream, PendingPayout
│   ├── instructions/
│   │   ├── vault_admin.rs          initialize, deposit, approvers, threshold, limits, report_accounting
│   │   ├── trade_governance.rs     create / approve / reject / cancel / expire proposals
│   │   ├── trade_execution.rs      execute_trade (PREDICT swap CPI)
│   │   ├── positions.rs            settle_position (PREDICT claim_winnings CPI)
│   │   ├── streams.rs · payouts.rs Payroll features
│   └── integrations/predict.rs     Market decoding and CPI builders
├── tests/
│   ├── trading.ts                  Governance, trading, settlement, accounting (30 tests)
│   ├── flowdren.ts                 Treasury, streams, payouts, READINESS regressions (25 tests)
│   ├── helpers.ts                  LiteSVM harness and PREDICT market helpers
│   └── fixtures/                   pm_amm.so, mpl_token_metadata.so, pm_amm.json (official IDL)
├── scripts/devnet-e2e.ts           Full journey against the live devnet PREDICT
└── web/
    ├── app/page.tsx                Landing page
    ├── app/app/…                   Overview, treasury, markets, proposals, approvals, portfolio, activity, settings
    ├── components/app/             Providers, Shell, transaction lifecycle, treasury context, proposal card, UI
    └── lib/                        config, flowdren client, PREDICT reads, formatting, IDLs
```

## Instructions

| Group | Instructions |
|---|---|
| Treasury | `initialize_vault`, `deposit` (anyone), `add_approver`, `remove_approver`, `set_approval_threshold`, `set_payout_threshold`, `set_max_trade_amount`, `report_accounting` |
| Governance | `create_trade_proposal`, `approve_trade`, `reject_trade`, `cancel_trade`, `expire_trade` |
| Trading | `execute_trade` (Buy or Sell, YES or NO, via PREDICT `swap`), `settle_position` (via PREDICT `claim_winnings`) |
| Payroll | `create_stream`, `withdraw_from_stream`, `pause_stream`, `cancel_stream`, `create_one_time_payout`, `approve_payout`, `execute_pending_payout`, `cancel_pending_payout` |

## Running

```bash
npm install && npm run build && npm run test:protocol
npm --prefix web install && npm --prefix web run dev     # http://localhost:3000
```
