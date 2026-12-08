# Flowdren

**Govern the capital. Trade the outcomes.**

Flowdren is an on-chain programmable treasury and governance protocol on **Solana** for DAOs, Web3 teams, and investment collectives. It enables shared USDC treasuries to participate in [PREDICT](https://predict-pm-amm.dev) (`pm-AMM`) prediction markets **without handing custody or unilateral signing power to any single keypair**.

Members propose `YES` or `NO` outcome trades with slippage bounds and expiration timestamps. Registered approvers vote on-chain. Once the required quorum is reached, the **Flowdren Anchor program itself** executes the trade atomically via Cross-Program Invocation (CPI), signing as the treasury's Program Derived Address (`Vault` PDA). USDC and outcome tokens never leave program custody, and every lamport/token movement reconciles against an on-chain ledger.

---

## 1. Project Status & Verification Summary

- **On-Chain Program (`programs/flowdren`)**: Implemented in Rust (`Anchor 0.31.1`, `sbpf v0`). Program ID: `D83V15P2gLAH12ESvRav9oxceCBckPM6ThQMY8C1YQFr`.
- **Protocol Test Suite (`tests/flowdren.ts`, `tests/trading.ts`)**: **55 integration tests** executed in-process via **LiteSVM** against the **real PREDICT pm-AMM bytecode** (`tests/fixtures/pm_amm.so` and `mpl_token_metadata.so`) dumped from Solana devnet.
- **Web Frontend (`web/`)**: Next.js 16 (App Router) + React 19 + TypeScript 5.9 application featuring:
  - A full dark-obsidian & ice-blue (`#AFDDFF`) **landing page** (`/`) with fixed navbar, video hero, kinetic black-and-white ticker strips, 12-column asymmetric Bento Grid, left-to-right moving primitive cards, and execution pipeline.
  - An **8-page live Treasury Web App** (`/app/*`) that reads real on-chain Solana state (Vaults, TradeProposals, MarketPositions, SPL balances, PREDICT markets, decoded transaction events) and signs real transactions via Wallet Standard (Phantom, Solflare, Backpack). No demo mode or simulated balances in `/app`.
- **Devnet Deployment**: Ready to deploy (`scripts/devnet-e2e.ts` implements the full devnet end-to-end journey); deploying `flowdren.so` to devnet requires ~4 devnet SOL for the deployer keypair.

---

## 2. System Architecture & Data Flow

```text
Next.js Frontend (/app/*, Wallet Standard)
   │  create_trade_proposal / approve_trade / reject_trade / execute_trade / settle_position
   ▼
Flowdren Program (D83V15P2gLAH12ESvRav9oxceCBckPM6ThQMY8C1YQFr)
   │  Vault PDA ["vault", authority] owns ["vault-usdc", vault] & outcome-token ATAs
   │  invoke_signed (signer = Vault PDA)
   ▼
PREDICT pm-AMM (GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y)
   └─ swap(direction, amount_in, min_output) & claim_winnings(_amount)
```

### Core On-Chain Accounts (PDAs)

| Account | PDA Seeds | Purpose |
|---|---|---|
| `Vault` | `["vault", authority]` | Stores authority, USDC mint/token account, ledger counters (`total_deposited`, `total_allocated`, `total_withdrawn`, `total_invested`, `total_divested`, `total_redeemed`), `reserved` capital, up to 5 `approvers`, `approval_threshold`, `payout_threshold`, `max_trade_amount`, `config_version`, and `proposal_count`. |
| `TradeProposal` | `["trade", vault, id]` | Stores target PREDICT market, `Buy`/`Sell`, `Yes`/`No` side, amount, `min_output`, rationale, `config_version` snapshot, approval/rejection counts, status (`Open`, `Approved`, `Rejected`, `Executed`, `Cancelled`, `Expired`), `expires_at`, and measured execution deltas. |
| `TradeApproval` | `["trade-vote", proposal, approver]` | Existence of this PDA records one approver's vote and structurally prevents double-voting. |
| `MarketPosition` | `["position", vault, market]` | Tracks cumulative `usdc_invested`, `usdc_returned`, outcome tokens bought/sold, position status, and realized PnL for a vault + market pair. |
| `Stream` | `["stream", vault, recipient]` | Bounded continuous USDC payment stream (`rate_per_second`, `start_timestamp`, `end_timestamp`, `total_withdrawn`, `paused`). |
| `PendingPayout` | `["payout", vault, payout_id]` | One-time payout queued for multi-approver sign-off when exceeding `payout_threshold`. |

---

## 3. On-Chain Security Guarantees

| # | Guarantee | Enforcement Mechanism |
|---|---|---|
| 1 | **Quorum before execution** | `execute_trade` requires `status == Approved` and `approvals >= required_approvals`. |
| 2 | **Strict voter eligibility & no double-voting** | `approve_trade` / `reject_trade` verify approver membership and derive a unique `TradeApproval` PDA per `(proposal, approver)`. |
| 3 | **Member-gated proposals & execution** | `is_member` checks restrict proposal creation and execution to the vault authority or registered approvers. |
| 4 | **Terminal state & expiry enforcement** | Proposals in `Rejected`, `Cancelled`, `Expired`, or `Executed` states—or past `expires_at`—cannot execute. |
| 5 | **Governance snapshot protection** | Modifying approvers or `approval_threshold` increments `Vault.config_version`, invalidating stale in-flight votes. |
| 6 | **No double-spending of vault USDC** | Open buy proposals reserve capital against the **actual** vault SPL token balance (`available = balance - reserved`). |
| 7 | **Slippage & trade-size caps** | Enforces `max_trade_amount` per proposal and verifies `min_output` via actual pre/post SPL token balance deltas. |
| 8 | **CPI target & market pinning** | `predict_program` is address-pinned (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`); market owner, byte length (`443`), and discriminator are validated on-chain. |
| 9 | **Verifiable ledger reconciliation** | `deposited + divested + redeemed - withdrawn - invested == token_balance`; `report_accounting` fails on-chain if an invariant breaks. |

---

## 4. Complete Instruction Surface (`programs/flowdren/src/lib.rs`)

### Treasury Administration (`instructions/vault_admin.rs`)
- `initialize_vault()` — Creates the `Vault` PDA and program-owned USDC token account.
- `deposit(amount)` — Transfers USDC into the vault token account and updates `total_deposited`.
- `add_approver(new_approver)` / `remove_approver(approver)` — Manages up to 5 approvers and bumps `config_version`.
- `set_approval_threshold(threshold)` — Sets required M-of-N approvals.
- `set_payout_threshold(threshold)` — Sets unilateral authority payout limit.
- `set_max_trade_amount(max_trade_amount)` — Caps maximum USDC per trade proposal.
- `report_accounting()` — On-chain assertion that ledger accounting reconciles with real SPL balances.

### Prediction-Market Governance & Execution (`instructions/trade_governance.rs`, `trade_execution.rs`, `positions.rs`)
- `create_trade_proposal(args)` — Creates a `TradeProposal`, reserves USDC (for buys), and validates the PREDICT market.
- `approve_trade()` / `reject_trade()` — Records an approver's vote via `TradeApproval` PDA.
- `cancel_trade()` / `expire_trade()` — Closes/finalizes unexecuted proposals and releases reserved capital.
- `execute_trade()` — Verifies quorum, invokes `PREDICT::swap` via `invoke_signed`, verifies balance deltas, updates `Vault` + `MarketPosition`.
- `settle_position()` — Invokes `PREDICT::claim_winnings` after market resolution, returning USDC to the vault and closing emptied outcome ATAs.

### Payroll Streams & One-Time Payouts (`instructions/streams.rs`, `payouts.rs`)
- `create_stream(rate_per_second, start_timestamp, end_timestamp)` — Creates a bounded USDC stream.
- `withdraw_from_stream()` — Lets the recipient claim accrued tokens.
- `pause_stream(paused)` / `cancel_stream()` — Freezes withdrawals or cancels and settles owed stream funds.
- `create_one_time_payout(payout_id, amount, execute_after)` — Executes immediately if `<= payout_threshold`, or queues a `PendingPayout`.
- `approve_payout()` / `execute_pending_payout()` / `cancel_pending_payout()` — Multi-approver workflow for large payouts.

---

## 5. Web Frontend & UI/UX (`web/`)

The frontend is built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS** (scoped to landing components), and custom CSS (`web/app.css`, `web/landing.css`) unified under a single **dark obsidian (`#000000` / `#080a0e`) + ice-blue (`#AFDDFF`)** architectural design system:

- **Branding & Assets**:
  - Custom geometric SVG favicon ([`web/app/icon.svg`](web/app/icon.svg)) and shared `<BrandLogo />` component ([`web/components/BrandLogo.tsx`](web/components/BrandLogo.tsx)).
  - 4 visual artworks in `web/public/` (`Glass flower 1.jpeg`, `Instagram.jpeg`, `_ (83).jpeg`, `_ (84).jpeg`).
- **Landing Page (`/`)**:
  - `Navbar.tsx` — Fixed `68px` glassmorphic navigation bar with numbered links (`01. TREASURY`–`04. GOVERNANCE`), program/cluster status pill, `Open App ↗` CTA, and mobile drawer.
  - `Hero.tsx` — Full-viewport architectural grid with background video, `[ TREASURY_PDA ]` / `[ APPROVER_QUORUM ]` / `[ PREDICT_CPI ]` nodes, and primary CTA.
  - `KineticStrips.tsx` — Dual opposing-direction movable **black & white** ticker strips with WCAG-compliant Pause/Play control.
  - `BentoGrid.tsx` — 12-column asymmetric Bento Grid integrating all 4 `web/public/` artworks cleanly with `object-contain` framing.
  - `MovingCards.tsx` — Left-to-right infinite moving protocol primitive cards (`initialize_vault`, `propose_trade`, `approve_trade`, `execute_trade`, `create_stream`, `redeem_position`) with hover-pause and Pause/Play toggle.
  - `ExecutionPipeline.tsx` — 4-step governed execution walkthrough, closing CTA, and footer.
- **Treasury App (`/app/*`)**:
  - `Shell.tsx` — Sticky dark sidebar with pill-rounded navigation items, `TreasurySelector` (address loader + member vault pills), network mismatch indicator, Wallet Standard `WalletMultiButton`, and live `TxTray` transaction status drawer.
  - **8 Pages**:
    1. `/app` — Overview (vault balances, ledger reconciliation status, open proposals, active positions)
    2. `/app/treasury` — Deposit USDC, manage streams, one-time payouts, and on-chain accounting ledger
    3. `/app/markets` — Live devnet PREDICT markets browser + quick trade proposal launcher
    4. `/app/proposals` — Create, inspect, cancel, expire, and execute trade proposals
    5. `/app/approvals` — Approver voting queue for pending trades and payouts
    6. `/app/portfolio` — Open/resolved `MarketPosition` tracking and `settle_position` redemptions
    7. `/app/activity` — Decoded on-chain Flowdren events feed
    8. `/app/settings` — Authority controls for approvers, approval threshold, payout threshold, and max trade amount

---

## 6. Repository Structure

```text
flowdren/
├── Anchor.toml                         # Anchor 0.31.1 workspace & program ID config
├── Cargo.toml                          # Rust workspace manifest
├── package.json                        # Root scripts: build, test, test:protocol, fixtures:dump, devnet:e2e, idl:sync
├── tsconfig.json                       # TypeScript config for Mocha/LiteSVM tests & devnet script
├── README.md                           # Comprehensive project & evaluation documentation (this file)
├── programs/
│   └── flowdren/
│       ├── Cargo.toml                  # Flowdren Anchor crate manifest
│       └── src/
│           ├── lib.rs                  # Program entrypoints (23 instructions)
│           ├── constants.rs            # Seeds, limits, PREDICT program ID
│           ├── errors.rs               # Custom Anchor error codes
│           ├── events.rs               # On-chain Anchor events
│           ├── integrations/predict.rs # PREDICT market account decoder & CPI builders
│           ├── state/                  # Vault, TradeProposal, TradeApproval, MarketPosition, Stream, PendingPayout
│           └── instructions/           # vault_admin, trade_governance, trade_execution, positions, streams, payouts
├── tests/
│   ├── flowdren.ts                     # Vault, stream, payout & accounting regression tests
│   ├── trading.ts                      # Governance, swap CPI, settlement & accounting tests
│   ├── helpers.ts                      # LiteSVM test harness
│   └── fixtures/                       # Devnet-dumped pm_amm.so, mpl_token_metadata.so, pm_amm.json
├── scripts/
│   └── devnet-e2e.ts                   # Live devnet end-to-end verification script
└── web/                                # Next.js 16 frontend
    ├── app/                            # App Router pages (/, /icon.svg, /app/*)
    ├── components/                     # BrandLogo, landing/*, app/*
    ├── lib/                            # Solana/Anchor client, PREDICT SDK wrapper, config, IDLs
    ├── public/                         # 4 visual assets used on the landing page
    ├── app.css                         # Dark obsidian + ice-blue theme for /app/*
    └── landing.css                     # Scoped styles & compositor-only animations for /
```

---

## 7. Quick Start & Commands

### Prerequisites
- **Rust** (`1.84+`), **Solana CLI** (Agave `2.x–4.x`), **Anchor CLI `0.31.1`**, **Node.js `>= 20`**.

### Build & Run Protocol Tests (LiteSVM — no validator or network required)
```bash
npm install
npm run build             # Builds SBF program, generates IDL/types, syncs IDL to web/lib/idl/
npm run test:protocol     # Runs all 55 tests in tests/flowdren.ts & tests/trading.ts
```

### Run & Build the Web Frontend
```bash
cp web/.env.example web/.env.local
npm --prefix web install
npm --prefix web run dev          # http://localhost:3000 (landing) and /app (treasury dashboard)
npm --prefix web run typecheck    # TypeScript verification
npm --prefix web exec next -- build --webpack web   # Production build verification
```

### Deploy to Devnet & Run Live E2E
```bash
solana program deploy -u devnet target/deploy/flowdren.so --program-id target/deploy/flowdren-keypair.json
npm run devnet:e2e
```

---

## 8. Devnet Constants & Trust Assumptions

- **PREDICT Program**: `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
- **Devnet Collateral (mUSDC, 6 decimals)**: `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`
- **Devnet Faucet**: `POST https://pm-amm-devnet.vercel.app/api/faucet` (`{"wallet": "<pubkey>"}`)
- **Trust Assumptions**:
  1. **Market Resolution**: PREDICT markets are resolved manually by their market creator (no decentralized oracle); the Flowdren UI displays the resolver pubkey on every market.
  2. **PREDICT Upgradeability**: PREDICT is BPF-upgradeable by its maintainers (`ETGKSFc7…`).
  3. **Vault Authority**: The vault authority manages the approver list and limits; for production treasuries, the authority itself should be a multisig.
  4. **Unilateral Payout Limit**: Streams and payouts at or below `payout_threshold` do not require approver votes (`0` by default once governance is configured).
