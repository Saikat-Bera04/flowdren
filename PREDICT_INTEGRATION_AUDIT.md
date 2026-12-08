# PREDICT integration audit

Can a Flowdren treasury PDA trade on PREDICT (pm-AMM) with its own USDC, hold the outcome tokens, and redeem them, all governed on-chain?

**Answer: yes.** PREDICT's trading and redemption instructions accept any `Signer` and only require that the user token accounts are owned by that signer. A PDA that signs through `invoke_signed` meets both requirements. Flowdren calls PREDICT by CPI with its vault PDA as the signer, so the treasury's USDC and outcome tokens never leave program custody.

Audit date: 8 December 2026. Source audited: `github.com/sparkfun-labs/pm-amm` at commit `d5b407b6dbb83272e7dcd5b767270d5fd64786f1` (15 October 2026).

### Evidence labels

| Tag | Meaning |
|---|---|
| **[SOURCE]** | Verified by reading PREDICT's source code, IDL or documentation |
| **[TESTED]** | Executed successfully against the real PREDICT bytecode. Where it was run is stated. |
| **[ASSUMED]** | Believed true but not verified |
| **[BLOCKED]** | Could not be done; the reason is given |

---

## 1. Protocol facts

| Item | Value | Evidence |
|---|---|---|
| Program ID (devnet and mainnet) | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | [SOURCE] HACKATHON.md, DEVNET.md, `idl/pm_amm.json` `address`. Confirmed executable on devnet through RPC. |
| Loader / upgradeability | BPF upgradeable. Program data account `4wBVEijk6s6F9NuYmTRxbMWPfAaFXRsNq54haAf88piF`. Upgrade authority `ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y`. | [SOURCE] RPC `getAccountInfo`. The authority matches DEVNET.md. |
| Framework | Anchor 1.0 (`anchor-lang = "1.0"`) | [SOURCE] `anchor/programs/pm_amm/Cargo.toml` |
| SDK | `@pm-amm/sdk` 0.2.0. Peer dependencies: `@anchor-lang/core ^1.0.1`, `@solana/web3.js ^1.98.4`, `@solana/spl-token ^0.4.14`. | [SOURCE] npm registry and `packages/sdk/package.json` |
| Devnet collateral | mock USDC (mUSDC) `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`, 6 decimals | [SOURCE] HACKATHON.md |
| Faucet | `POST https://pm-amm-devnet.vercel.app/api/faucet {"wallet": …}` gives 1,000 mUSDC, at most once per hour per wallet | [SOURCE] HACKATHON.md, DEVNET.md |
| Market discovery | `getProgramAccounts` with `dataSize = 443`. 15,500 such accounts existed on devnet at audit time. | [SOURCE] SDK `fetchAllMarkets(443)`. The count is from RPC. |
| Protocol DAO fee account | The mUSDC ATA of `4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph` exists on devnet | [SOURCE] `swap.rs` `PROTOCOL_DAO`. Existence confirmed through RPC. |
| Swap fee | 2% of the USDC leg, split 50/50 between the DAO and the market creator | [SOURCE] `swap.rs` `SWAP_FEE_BPS = 200` |
| Resolution | Manual. The market `authority` calls `resolve_market` after `end_ts`. There is no oracle. | [SOURCE] `resolve_market.rs`, HACKATHON.md §6 |
| Minimum market duration | 300 s | [SOURCE] HACKATHON.md §6 |

## 2. Instructions Flowdren uses

Discriminators come from `idl/pm_amm.json`.

### `swap(direction: SwapDirection, amount_in: u64, min_output: u64)`

Discriminator: `[248,198,158,145,225,117,135,200]`. `SwapDirection` is a Borsh enum: `UsdcToYes=0`, `UsdcToNo=1`, `YesToUsdc=2`, `NoToUsdc=3`, `YesToNo=4`, `NoToYes=5`.

| # | Account | Writable | Signer | Constraint in PREDICT (`swap.rs`) |
|---|---|---|---|---|
| 0 | `signer` | ✓ | ✓ | `Signer<'info>`. No on-curve check. |
| 1 | `market` | ✓ | | `has_one = yes_mint, no_mint, vault, collateral_mint` |
| 2 | `collateral_mint` | | | |
| 3 | `yes_mint` | ✓ | | |
| 4 | `no_mint` | ✓ | | |
| 5 | `vault` | ✓ | | PREDICT's USDC pool, seeds `["vault", market]` |
| 6 | `user_collateral` | ✓ | | `mint == market.collateral_mint`, `owner == signer` |
| 7 | `user_yes` | ✓ | | `mint == market.yes_mint`, `owner == signer` |
| 8 | `user_no` | ✓ | | `mint == market.no_mint`, `owner == signer` |
| 9 | `dao_usdc` | ✓ | | `owner == PROTOCOL_DAO`, collateral mint |
| 10 | `creator_usdc` | ✓ | | Optional. If absent, the signer must be `market.authority`. If present, `owner == market.authority`. |
| 11 | `token_program` | | | SPL Token |

For a buy, PREDICT moves USDC out of `user_collateral` using `authority: signer` (a plain `CpiContext::new`). That transfer is valid when `signer` is a PDA whose signature Flowdren supplies through `invoke_signed`, because SPL Token only checks `is_signer` on the owner account. PREDICT then mints outcome tokens to `user_yes` or `user_no`. [SOURCE]

### `claim_winnings(_amount: u64)`

Discriminator: `[161,215,24,59,14,236,242,221]`.

Accounts: `signer` (writable, signer), `market`, `collateral_mint`, `yes_mint` (writable), `no_mint` (writable), `vault` (writable), `user_yes` (writable), `user_no` (writable), `user_collateral` (writable), `token_program`. All user accounts must have `owner == signer`.

Behaviour:
- It requires `market.resolved`.
- It burns **all** of the signer's YES and NO tokens and pays 1 USDC per winning token from PREDICT's vault.
- It then **closes** the emptied `user_yes` and `user_no` accounts and sends their rent to `signer`.
- It fails with `InsufficientBalance` when both token balances are 0, so a second claim cannot succeed. [SOURCE]

### Market account layout (443 bytes)

| Field | Byte offset |
|---|---|
| discriminator `[219,190,213,55,0,227,198,154]` | 0 |
| `authority` | 8 |
| `market_id` | 40 |
| `collateral_mint` | 48 |
| `yes_mint` | 80 |
| `no_mint` | 112 |
| `vault` | 144 |
| `start_ts` | 176 |
| `end_ts` | 184 |
| `l_zero`, `reserve_yes`, `reserve_no` | 192, 208, 224 |
| `resolved` | 312 |
| `winning_side` (1 = Yes, 2 = No) | 313 |

[SOURCE] `state.rs` `Market` and `Market::LEN`

## 3. CPI feasibility: the eight questions

| # | Question | Finding | Evidence |
|---|---|---|---|
| 1 | Can Flowdren call PREDICT by CPI? | Yes. PREDICT is a normal Anchor program and nothing in it restricts the caller. The call stack is Flowdren → PREDICT → SPL Token, which is depth 3 of the allowed 4. | [SOURCE] / [TESTED] |
| 2 | Can the treasury PDA authorize the USDC transfer? | Yes. PREDICT's transfer uses `authority: signer`, and Flowdren signs for the vault PDA with seeds `["vault", authority, bump]`. | [SOURCE] / [TESTED] |
| 3 | Does PREDICT accept a PDA signer? | Yes. `signer: Signer<'info>` only checks `is_signer`. | [SOURCE] / [TESTED] |
| 4 | Can outcome tokens sit in a treasury-controlled account? | Yes. They go to associated token accounts owned by the vault PDA, which satisfy `owner == signer`. | [SOURCE] / [TESTED] |
| 5 | Can the treasury PDA redeem? | Yes. `claim_winnings` has the same signer model. Rent from the closed accounts returns to the vault PDA. | [SOURCE] / [TESTED] |
| 6 | Can all accounts be passed safely? | Yes, with the checks in §5. | [SOURCE] |
| 7 | Is execution atomic? | Yes. The governance check, the swap CPI, the balance-delta measurement and the accounting update all run in one instruction. Any failure reverts everything. | [TESTED] |
| 8 | Is it available on devnet? | Yes. The program is executable, the DAO fee ATA exists, and the markets and faucet are live. | [SOURCE] / devnet run: see §7 |

**Wallet-assisted execution is not needed.** Because the PDA can sign, no externally controlled key ever holds treasury funds.

## 4. Implemented architecture

```
member wallet ──create_trade_proposal──▶ Flowdren (reserves USDC; validates the PREDICT market)
approvers     ──approve_trade / reject_trade──▶ Flowdren (one TradeApproval PDA per approver)
any member    ──execute_trade──▶ Flowdren
                                  ├─ checks: Approved, not expired, config_version unchanged, member, limits
                                  ├─ checks: market owner/discriminator, mints and vault match the market
                                  ├─ invoke_signed(PREDICT::swap, signer = vault PDA)
                                  │     USDC: vault-usdc (PDA) ──▶ PREDICT vault (+ DAO / creator fees)
                                  │     YES or NO tokens minted ──▶ ATA(vault PDA)
                                  ├─ reload balances; require spent == amount and received ≥ min_output
                                  └─ update the Vault ledger, MarketPosition and proposal (status Executed)
anyone        ──settle_position──▶ Flowdren ── invoke_signed(PREDICT::claim_winnings) ── USDC ▶ vault-usdc
```

Implementation:
- `programs/flowdren/src/integrations/predict.rs`: CPI builders and market decoding.
- `programs/flowdren/src/instructions/trade_execution.rs`: `execute_trade`.
- `programs/flowdren/src/instructions/positions.rs`: `settle_position`.

**Why the instructions are built by hand.** PREDICT is built with Anchor 1.0 and Flowdren with Anchor 0.31. Importing PREDICT's crate with the `cpi` feature would pull two incompatible `anchor-lang` versions into one build. Flowdren therefore encodes the instructions from the IDL discriminators and Borsh argument layout, and reads `Market` at fixed offsets after checking the account's owner, size and discriminator.

## 5. Security analysis of the integration

| Risk | Mitigation |
|---|---|
| A caller passes a malicious program as "PREDICT" to steal the PDA signature | `predict_program` is pinned with `#[account(address = PREDICT_PROGRAM_ID)]`, and `check_program` repeats the check inside every CPI helper. |
| A fake market account | `MarketView::load` requires `owner == PREDICT_PROGRAM_ID`, `len == 443` and the `Market` discriminator. |
| Mints or vault mixed from a different market | Flowdren requires `yes_mint`, `no_mint` and `predict_vault` to equal the market's fields. PREDICT's own `has_one` constraints check them again. |
| A market whose collateral is not the treasury's USDC | Flowdren checks `market.collateral_mint == vault.usdc_mint` at proposal time and again at execution. |
| Swapping more or less than was approved | The approved `amount` is passed as `amount_in`. Afterwards Flowdren checks `usdc_before − usdc_after == amount` exactly. |
| Slippage | The approved `min_output` is passed to PREDICT, and Flowdren separately checks the measured token delta is ≥ `min_output`. |
| Fee recipients | PREDICT validates `dao_usdc` and `creator_usdc` itself. `creator_usdc` is always supplied, because the vault PDA is never a market creator. |
| An upgrade to PREDICT | **Residual trust.** PREDICT is upgradeable by `ETGKSFc7…`, and a malicious upgrade could alter behaviour. Flowdren's measured balance checks limit what a buy can take to the approved `amount`, but they cannot protect outcome-token value. |
| Resolution honesty | **Residual trust.** Market resolution is manual, by the market authority, with no oracle. Treasuries should only trade markets whose resolver they trust. |

## 6. Accounting consequences

- **Price.** The `amount` in a buy proposal is the **gross** USDC, including the 2% fee. PREDICT trades `0.98 × amount` on the curve. Outcome tokens received are measured, not estimated.
- **Valuation.** A winning token redeems for exactly 1 USDC and a losing token for 0, so realized PnL after settlement is exact: `usdc_returned − usdc_invested`.
- **Open positions.** Their value depends on the curve price (`priceFromReserves` with `L_eff = L0·√(T−t)`). Flowdren stores no unrealized PnL on-chain. The frontend may show an estimate, labelled as an estimate.
- **Rent.** `claim_winnings` closes the emptied YES and NO accounts and sends their rent lamports (SOL, not USDC) to the vault PDA. This does not affect USDC accounting.

## 7. Test results

### 7.1 Real PREDICT bytecode in LiteSVM: **[TESTED]**

`tests/trading.ts` loads three programs into LiteSVM:
- the Flowdren build;
- the PREDICT program **dumped from devnet** (`solana program dump`, sha256 `f8c52a12…3460`);
- Metaplex Token Metadata, also dumped from devnet. PREDICT's `initialize_market` calls it by CPI.

Markets are created, liquidity is added, and markets are traded, resolved and claimed by that bytecode, driven through PREDICT's official IDL. Nothing about PREDICT is mocked. The one local substitution is the collateral: a test mint stands in for mUSDC, because the test must be able to mint it. PREDICT is collateral-agnostic by design, so this changes nothing about its behaviour. A test also proves PREDICT rejects a market with the wrong collateral.

Result: `npm run test:protocol` gives **55 passing**. That is 30 governance, trading and settlement tests plus 25 treasury, stream and payout tests.

| Verified behaviour | Test |
|---|---|
| The treasury PDA signs PREDICT `swap` by CPI. Logs show `Program GV1FMGH… invoke [2]` → `Instruction: Swap` → `success`. | "executes the trade…" |
| Exactly the approved USDC leaves the treasury. The minted YES supply equals the YES received by an account **owned by the vault PDA**. | same |
| Trade accounting: `total_invested`, the position counters and the proposal's measured `input_spent` / `output_received` are all updated, and the ledger reconciles with the token balance | same + `report_accounting` |
| PREDICT `claim_winnings` by CPI pays 1 USDC per winning token into the treasury. PREDICT closes the emptied token account. | "redeems winning YES tokens…" |
| A losing position settles for 0 and realized PnL equals −invested | same |
| Governed sell (`YesToUsdc`) before resolution credits USDC and `total_divested` | "sells part of the YES position…" |
| A `min_output` above the achievable output is rejected by PREDICT (`SlippageExceeded`). Balances and the reservation are unchanged. | "min-output protection…" |
| A substituted program in place of PREDICT is rejected | "rejects a substituted PREDICT program" |
| A mismatched PREDICT vault account is rejected | "rejects market accounts that do not belong…" |
| A non-PREDICT market account and a wrong-collateral market are both rejected | governance tests |
| A resolved market cannot be traded, and an unresolved market cannot be settled | settlement tests |
| A position cannot be settled twice | "a position cannot be redeemed twice" |

Measured compute: `execute_trade` uses about **253,000 CU** including the PREDICT swap. `settle_position` uses about **36,500 CU**. Clients must request a compute budget above the 200k default: the frontend requests 400k.

**Mutation check.** Deleting the two approval checks in `execute_trade` made 7 tests fail. The checks were then restored and the suite passes again. The tests do detect broken governance.

### 7.2 Live devnet: partially done

| Item | Status |
|---|---|
| PREDICT executable at `GV1FMGH…`, upgrade authority `ETGKSFc7…` | **[TESTED]** RPC |
| DAO mUSDC fee account exists | **[TESTED]** RPC |
| Market discovery: 1,723 open mUSDC markets decoded with the official IDL and priced with `@pm-amm/sdk/math` | **[TESTED]**. The `web/lib/predict.ts` code ran against the devnet RPC, and the page was rendered in headless Chrome. |
| Flowdren deployed on devnet and the full journey run by `scripts/devnet-e2e.ts` | **[BLOCKED]** No devnet SOL. Public airdrops returned "rate limit reached", and the PREDICT faucet returned "daily cap, try again in 9 h". The deployer address and the commands to finish are in README.md. |

The bytecode run in §7.1 is the bytecode deployed on devnet, so the devnet run is expected to behave identically. That expectation stays **[ASSUMED]** until `scripts/devnet-e2e.ts` has run.

## 8. Blockers and limitations

1. **Devnet deployment needs about 4 SOL.** This is an operational blocker, not a technical one. See §7.2.
2. **Original program ID.** `D83V15P2…` (in `declare_id!`) has never been deployed on devnet or mainnet, and its keypair is not in this checkout. To deploy, either restore the original keypair to `target/deploy/flowdren-keypair.json`, or run `anchor keys sync` to adopt a new ID and rebuild.
3. **Resolution trust.** PREDICT markets are resolved by their creator. Flowdren shows the resolver address on every market, but it cannot make resolution trustless.
4. **PREDICT upgradeability.** See §5. The audited source commit and the dumped bytecode hash are recorded above. Re-run `npm run fixtures:dump` and the tests after any PREDICT upgrade.
5. **Valuation of open positions.** On-chain, Flowdren records only measured flows and realized PnL. Open-position value in the UI is a spot-price **estimate**: it uses stored reserves and ignores PREDICT's accrual until the next swap. Off-chain quotes can therefore differ from execution, which is why `min_output` is enforced on-chain.
6. **Price movement during voting.** Prices can move while approvers vote. A stale `min_output` makes execution fail safely, with nothing spent. The proposal must then be cancelled and re-proposed.
