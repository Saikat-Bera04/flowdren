# Flowdren

**Govern the capital. Trade the outcomes.**

Flowdren is a treasury for DAOs, Web3 organizations and investment groups that want to put shared USDC into Solana prediction markets without handing one person the keys. Members propose YES or NO positions on [PREDICT](https://predict-pm-amm.dev) markets. Approvers vote on-chain. Once the approval threshold is met, the **Flowdren program itself** executes the trade by CPI, signing as the treasury PDA.

USDC and outcome tokens never leave program custody. Every movement is recorded in an on-chain ledger that reconciles with the vault's real token balance.

> **Status (8 December 2026)**
> - The protocol is implemented and tested: **55 passing tests** against the real PREDICT bytecode dumped from devnet.
> - The frontend reads live devnet PREDICT markets.
> - Deploying Flowdren to devnet is **blocked only on devnet SOL** (faucets were rate-limited). See [Deploying to devnet](#deploying-to-devnet).
> - Full findings: [PREDICT_INTEGRATION_AUDIT.md](PREDICT_INTEGRATION_AUDIT.md).

## What the program enforces

| Guarantee | Where it is enforced |
|---|---|
| A trade cannot execute until `approval_threshold` approvers have voted for it | `execute_trade` requires status `Approved` and `approvals ≥ required` |
| Only registered approvers can vote, and each can vote once | `vote` checks membership; one `TradeApproval` PDA per (proposal, approver) |
| Only members (the authority or approvers) can propose or execute | `is_member` checks |
| Rejected, cancelled, expired or executed proposals cannot execute | status machine plus the `expires_at` check |
| Changing approvers or the threshold invalidates in-flight votes | `config_version` snapshot on every proposal |
| Two proposals cannot spend the same USDC | buy proposals reserve their amount against the **real** token balance |
| Per-trade cap and minimum output | `max_trade_amount`; `min_output` is passed to PREDICT and re-checked from measured balance deltas |
| The treasury PDA can only sign for the real PREDICT program | `predict_program` is address-pinned; the market's owner, size and discriminator are checked |
| Accounting reconciles | `deposited + divested + redeemed − withdrawn − invested == token balance`; `report_accounting` fails on-chain if not |

## Architecture

```
Next.js app (wallet signs)
   │ create_trade_proposal / approve_trade / reject_trade / execute_trade / settle_position
   ▼
Flowdren program ── Vault PDA ["vault", authority] owns ["vault-usdc", vault] and the outcome-token ATAs
   │ invoke_signed (signer = Vault PDA)
   ▼
PREDICT pm-AMM  GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y  (swap, claim_winnings)
```

Accounts:

| Account | Seeds | Purpose |
|---|---|---|
| `Vault` | `["vault", authority]` | Ledger counters, reserved capital, approvers, threshold, limits, `config_version`, proposal counter |
| `TradeProposal` | `["trade", vault, id]` | Market, Buy or Sell, YES or NO, amount, min output, rationale, votes, status, expiry, and the measured result |
| `TradeApproval` | `["trade-vote", proposal, approver]` | One vote; its existence prevents double voting |
| `MarketPosition` | `["position", vault, market]` | Invested and returned USDC, tokens bought and sold, status, realized PnL |
| `Stream`, `PendingPayout` | unchanged seeds | The original payroll features, with their accounting fixed (see READINESS.md) |

Source layout:

```
programs/flowdren/src/
  lib.rs                     instruction entry points
  constants.rs errors.rs events.rs
  state/                     vault, trade_proposal, trade_approval, market_position, stream, payout
  instructions/              vault_admin, trade_governance, trade_execution, positions, streams, payouts
  integrations/predict.rs    PREDICT market decoding and CPI builders (swap, claim_winnings)
tests/
  trading.ts                 governance, trading, settlement and accounting against the real PREDICT bytecode
  flowdren.ts                treasury, streams, payouts and READINESS regressions
  helpers.ts                 LiteSVM harness
  fixtures/                  pm_amm.so and mpl_token_metadata.so (dumped from devnet), pm_amm.json (official IDL)
scripts/devnet-e2e.ts        full journey against the live devnet PREDICT
web/                         Next.js app (landing at /, treasury app at /app)
```

## Quick start

Prerequisites:
- Rust
- Solana CLI (Agave 2.x–4.x)
- Anchor CLI **0.31.1**
- Node ≥ 20

See [COMMANDS.md](COMMANDS.md) for installation.

```bash
npm install
npm run build             # SBF build (sbpf v0) + IDL + copies the IDL into web/
npm run test:protocol     # 55 tests in LiteSVM with the real PREDICT bytecode
```

`npm test` runs both steps.

The tests need no validator and no network: [LiteSVM](https://github.com/LiteSVM/litesvm) runs the programs in-process and lets the tests move the clock forward. That matters because PREDICT markets last at least 300 s before they can resolve.

### Frontend

```bash
cp web/.env.example web/.env.local     # adjust if you deploy your own program ID
npm --prefix web install
npm --prefix web run dev               # http://localhost:3000, app at /app
```

The app has eight pages: Overview, Treasury, Prediction Markets, Trade Proposals, Approvals, Portfolio, Activity and Settings. All data is read from Solana: the vault and proposal accounts, SPL token balances, PREDICT market accounts, and events decoded from transaction logs.

There is no demo mode and no simulated state. Each transaction shows its progress: checking, awaiting signature, submitted, confirming, then confirmed or failed, with an explorer link. Success is shown only after confirmation.

Wallets are discovered through the Wallet Standard, so Phantom, Solflare and Backpack work with no extra code. Explicit Phantom and Solflare adapters are also registered as a fallback for older extension builds.

### Hosted frontend (Vercel)

The Next.js app lives in `web/`. Set the Vercel project's **Root Directory** to `web` and use the Node.js version pinned in `.nvmrc`. [`web/vercel.json`](web/vercel.json) pins the Next.js framework preset.

Set `NEXT_PUBLIC_SOLANA_CLUSTER`, `NEXT_PUBLIC_RPC_URL` and (once deployed) `NEXT_PUBLIC_FLOWDREN_PROGRAM_ID` in the project's environment variables. The build fails on any TypeScript error, so run `npm --prefix web run typecheck` before pushing. CI runs the same web build plus `cargo check` on every push and pull request.

## Deploying to devnet

1. Get about **4 devnet SOL** for the deployer. Use `solana airdrop 2` (rate-limited), <https://faucet.solana.com>, or the PREDICT faucet.
2. Choose the program ID:
   - **Original ID** `D83V15P2…`: put its keypair at `target/deploy/flowdren-keypair.json`.
   - **New ID**: run `anchor keys sync && npm run build`. This rewrites `declare_id!` and `Anchor.toml`.
3. Deploy:
   ```bash
   solana program deploy -u devnet target/deploy/flowdren.so --program-id target/deploy/flowdren-keypair.json
   ```
4. Run the end-to-end journey against the live PREDICT deployment:
   ```bash
   npm run devnet:e2e
   ```
   The script:
   1. funds itself with mUSDC from the faucet;
   2. creates a real PREDICT market;
   3. creates and funds the treasury, then adds two approvers with a threshold of 2;
   4. proposes a trade and shows that execution is blocked at 0/2 and 1/2 and that an outsider's vote is rejected;
   5. approves and executes the trade through PREDICT;
   6. waits for the market to end, resolves it, redeems through PREDICT, and checks the accounting.

   Every step prints an explorer link.
5. Point the web app at the program: set `NEXT_PUBLIC_FLOWDREN_PROGRAM_ID` in `web/.env.local`.

## Devnet constants (PREDICT)

| | |
|---|---|
| PREDICT program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| mUSDC (6 decimals) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| Faucet | `POST https://pm-amm-devnet.vercel.app/api/faucet {"wallet": "<pubkey>"}` |
| Flowdren program (source) | `D83V15P2gLAH12ESvRav9oxceCBckPM6ThQMY8C1YQFr` (not yet deployed; see above) |

## Trust assumptions

Flowdren removes single-key control of treasury funds. It does not remove these:

- **Market resolution.** PREDICT markets are resolved manually by their creator. The UI shows the resolver for every market.
- **PREDICT upgrades.** PREDICT can be upgraded by its maintainers (`ETGKSFc7…`).
- **The vault authority** manages the approver list and limits. It cannot move trade funds alone once a threshold is set, but it could add approvers it controls. For real funds, make the authority a multisig.
- **The authority's unilateral limit.** Payouts and streams below `payout_threshold` need no approvals. The default is 0 once governance is configured.

## Documentation

- [PREDICT_INTEGRATION_AUDIT.md](PREDICT_INTEGRATION_AUDIT.md): protocol facts, the CPI feasibility analysis, security analysis and evidence.
- [READINESS.md](READINESS.md): the earlier blockers and how each was resolved, plus what remains.
- [COMMANDS.md](COMMANDS.md): toolchain setup, commands and troubleshooting.
- [project.md](project.md): project overview and file map.
