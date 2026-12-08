# Flowdren readiness: 8 December 2026

This supersedes the review dated 17 November 2026. Each earlier blocker is listed with its resolution and the test that covers it.

## Earlier blockers

| # | Finding (17 Nov) | Resolution | Regression test (`tests/flowdren.ts`) |
|---|---|---|---|
| 1 | Payout accounting could overcommit funds | There is now one model: `reserved` is checked against the **real** token balance (`available = balance − reserved`). Paid-out funds leave the balance, so they can never be reserved again. | "cannot reserve more than the real unreserved balance" |
| 2 | Open-ended streams had no funding cap | Streams must have an end time. The full budget is reserved at creation and released as it is withdrawn or cancelled. | "creates a bounded stream and reserves its full budget" |
| 3 | Cancellation destroyed unpaid entitlement | `cancel_stream` pays out everything vested but not withdrawn, even while the stream is paused, then releases the rest | "cancel pays vested-but-unwithdrawn funds…" |
| 4 | Scheduling was inconsistent | Immediate payouts honour `execute_after`. Approvals are recorded even when execution is not ready, and `execute_pending_payout` runs later. | "future execute_after: approvals are kept…", "small payout with a future date is time-locked" |
| 5 | Pause semantics were undefined | Pause is now documented as a **withdrawal freeze**: vesting continues and cancellation still pays out what was earned | "pause freezes withdrawals…" |
| — | Approval settings could change under existing payouts | `config_version` snapshot. Stale approvals are rejected, and the authority can cancel the payout to release its funds. | "config changes invalidate pending approvals…" |
| — | The authority could pay anything without approval (`payout_threshold` defaulted to `u64::MAX`) | The default is now 0. Once a threshold is set, streams and payouts above the authority's limit need approvals. | "streams above the unilateral limit are refused…" |

The prediction-market features have their own suite (`tests/trading.ts`, 30 tests). See PREDICT_INTEGRATION_AUDIT.md §7.

## Verification performed

| Check | Result |
|---|---|
| `cargo check -p flowdren` | passes |
| `npm run build` (Anchor 0.31.1, sbpf v0, IDL) | passes; `flowdren.so` is 568 KB |
| `npm run test:protocol` (LiteSVM with real PREDICT bytecode) | **55 passing** |
| Mutation: removing the approval checks in `execute_trade` | 7 tests fail as expected; checks restored |
| `npm --prefix web run build` (Next.js, includes TypeScript) | passes; 10 routes |
| Frontend market data against live devnet | 1,723 open mUSDC markets loaded and rendered |
| Devnet deployment and `scripts/devnet-e2e.ts` | **not run**: no devnet SOL (faucets rate-limited and capped) |

## Remaining work and known limits

- **Devnet deployment and the live end-to-end run** are blocked on SOL. The steps are in README.md.
- **Program ID.** `D83V15P2…` was never deployed and its keypair is not in this checkout. Restore it, or adopt a new ID with `anchor keys sync`.
- **Frontend transactions** are type-checked against the generated IDL types: `accountsStrict` requires every account. The browser has only exercised the read paths. No wallet-signed transaction has been sent from the UI, because there is no deployed program to send to.
- **Not a security audit.** These are an engineer's tests and source review. Before real funds: an external audit, the authority behind a multisig, and monitoring.
- **One stream per vault/recipient pair** (PDA seeds). This is unchanged.
- **Approver cap** of 5, so payout bitmasks fit a `u8`.
