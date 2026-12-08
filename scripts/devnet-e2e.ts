/**
 * Devnet end-to-end: the whole Flowdren journey against the LIVE PREDICT
 * deployment (GV1FMGH…) with mock USDC (mUSDC).
 *
 *   npx ts-node scripts/devnet-e2e.ts
 *
 * Requires: Flowdren deployed to devnet at the ID in target/idl/flowdren.json,
 * and a funded authority keypair at $FLOWDREN_AUTHORITY (default
 * ~/.config/solana/id.json). Approver keys are generated per run and saved
 * under .devnet/ (gitignored). Every signature is printed with an explorer
 * link; nothing is simulated.
 */
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import flowdrenIdl from "../target/idl/flowdren.json";
import pmAmmIdl from "../tests/fixtures/pm_amm.json";

const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const PREDICT_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const METAPLEX_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const MARKET_SECS = Number(process.env.MARKET_SECS ?? 330);

const conn = new Connection(RPC, "confirmed");
const loadKey = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
const authority = loadKey(process.env.FLOWDREN_AUTHORITY ?? path.join(os.homedir(), ".config/solana/id.json"));
const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(authority), { commitment: "confirmed" });
const flowdren = new Program(flowdrenIdl as any, provider) as any;
const predict = new Program(pmAmmIdl as any, provider) as any;
const link = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const u64le = (n: number | BN) => new BN(n).toArrayLike(Buffer, "le", 8);
const pda = (seeds: Buffer[], p = flowdren.programId) => PublicKey.findProgramAddressSync(seeds, p)[0];
const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(label: string, ixs: TransactionInstruction[], signers: Keypair[]) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
  const sig = await sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });
  console.log(`  ✓ ${label}\n    ${link(sig)}`);
  return sig;
}

async function expectFailure(label: string, fn: () => Promise<unknown>, needle: string) {
  try {
    await fn();
  } catch (e: any) {
    const text = String(e?.message) + (e?.logs ?? e?.transactionLogs ?? []).join("\n");
    if (text.includes(needle)) return console.log(`  ✓ ${label} (rejected on-chain: ${needle})`);
    throw new Error(`${label}: unexpected error ${text}`);
  }
  throw new Error(`${label}: expected failure ${needle}, but it succeeded`);
}

function persistentKey(name: string): Keypair {
  const dir = path.join(__dirname, "..", ".devnet");
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${name}.json`);
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(Array.from(Keypair.generate().secretKey)));
  return loadKey(f);
}

async function faucet(wallet: PublicKey) {
  const r = await fetch(FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: wallet.toBase58() }) });
  console.log(`  faucet → ${r.status} ${await r.text()}`);
}

async function main() {
  console.log(`Flowdren ${flowdren.programId.toBase58()} on ${RPC}`);
  console.log(`authority ${authority.publicKey.toBase58()}  SOL ${(await conn.getBalance(authority.publicKey)) / LAMPORTS_PER_SOL}`);
  const [alice, bob] = [persistentKey("approver-alice"), persistentKey("approver-bob")];
  const outsider = Keypair.generate();

  // ── 0. Funds ────────────────────────────────────────────────────────────
  const authUsdc = ata(MUSDC, authority.publicKey);
  const bal = await getAccount(conn, authUsdc).then((a) => Number(a.amount)).catch(() => 0);
  if (bal < 200e6) await faucet(authority.publicKey);
  for (const w of [alice, bob, outsider]) {
    if ((await conn.getBalance(w.publicKey)) < 0.02 * LAMPORTS_PER_SOL) {
      await send(`fund ${w.publicKey.toBase58().slice(0, 6)} with 0.03 SOL`, [SystemProgram.transfer({ fromPubkey: authority.publicKey, toPubkey: w.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL })], [authority]);
    }
  }

  // ── 1. A real PREDICT market (created by the authority's wallet) ───────
  console.log("\n1. Create PREDICT market (live program)");
  const marketId = Math.floor(Math.random() * 2 ** 40);
  const market = pda([Buffer.from("market"), u64le(marketId)], PREDICT_ID);
  const yesMint = pda([Buffer.from("yes_mint"), market.toBuffer()], PREDICT_ID);
  const noMint = pda([Buffer.from("no_mint"), market.toBuffer()], PREDICT_ID);
  const pVault = pda([Buffer.from("vault"), market.toBuffer()], PREDICT_ID);
  const meta = (m: PublicKey) => pda([Buffer.from("metadata"), METAPLEX_ID.toBuffer(), m.toBuffer()], METAPLEX_ID);
  const endTs = Math.floor(Date.now() / 1000) + MARKET_SECS;
  await send("initialize_market + deposit_liquidity (50 mUSDC)", [
    await predict.methods.initializeMarket(new BN(marketId), new BN(endTs), `Flowdren e2e ${marketId}`, 5000).accountsStrict({
      authority: authority.publicKey, market, collateralMint: MUSDC, yesMint, noMint, vault: pVault,
      yesMetadata: meta(yesMint), noMetadata: meta(noMint), tokenMetadataProgram: METAPLEX_ID,
      systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID, rent: SYSVAR_RENT_PUBKEY,
    }).instruction(),
    await predict.methods.depositLiquidity(new BN(50e6)).accountsStrict({
      signer: authority.publicKey, market, collateralMint: MUSDC, vault: pVault, userCollateral: authUsdc,
      lpPosition: pda([Buffer.from("lp"), market.toBuffer(), authority.publicKey.toBuffer()], PREDICT_ID),
      systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID,
    }).instruction(),
  ], [authority]);
  console.log(`  market ${market.toBase58()}`);

  // ── 2. Treasury ─────────────────────────────────────────────────────────
  console.log("\n2. Treasury");
  const vault = pda([Buffer.from("vault"), authority.publicKey.toBuffer()]);
  const vaultUsdc = pda([Buffer.from("vault-usdc"), vault.toBuffer()]);
  if (!(await conn.getAccountInfo(vault))) {
    await send("initialize_vault", [await flowdren.methods.initializeVault().accountsStrict({
      authority: authority.publicKey, usdcMint: MUSDC, vault, usdcTokenAccount: vaultUsdc,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId, rent: SYSVAR_RENT_PUBKEY,
    }).instruction()], [authority]);
  }
  await send("deposit 100 mUSDC", [await flowdren.methods.deposit(new BN(100e6)).accountsStrict({
    depositor: authority.publicKey, vault, depositorUsdcTokenAccount: authUsdc, usdcTokenAccount: vaultUsdc, tokenProgram: TOKEN_PROGRAM_ID,
  }).instruction()], [authority]);
  const admin = async (m: string, arg: any) => send(`${m}(${arg?.toBase58?.() ?? arg})`, [await flowdren.methods[m](arg).accountsStrict({ authority: authority.publicKey, vault }).instruction()], [authority]);
  let v = await flowdren.account.vault.fetch(vault);
  for (const a of [alice, bob]) {
    if (!v.approvers.slice(0, v.approverCount).some((k: PublicKey) => k.equals(a.publicKey))) await admin("addApprover", a.publicKey);
  }
  v = await flowdren.account.vault.fetch(vault);
  if (v.approvalThreshold !== 2) await admin("setApprovalThreshold", 2);

  // ── 3. Proposal + governance ────────────────────────────────────────────
  console.log("\n3. Governance");
  v = await flowdren.account.vault.fetch(vault);
  const proposal = pda([Buffer.from("trade"), vault.toBuffer(), u64le(v.proposalCount)]);
  await send("alice proposes: BUY YES for 10 mUSDC, min 5 YES", [await flowdren.methods.createTradeProposal({
    action: { buy: {} }, side: { yes: {} }, amount: new BN(10e6), minOutput: new BN(5e6), ttlSeconds: new BN(3600), rationale: "devnet e2e",
  }).accountsStrict({ proposer: alice.publicKey, vault, usdcTokenAccount: vaultUsdc, market, proposal, systemProgram: SystemProgram.programId }).instruction()], [alice]);

  const execIx = async (executor: Keypair) => flowdren.methods.executeTrade().accountsStrict({
    executor: executor.publicKey, vault, usdcTokenAccount: vaultUsdc, proposal, market, usdcMint: MUSDC, yesMint, noMint,
    predictVault: pVault, treasuryYes: ata(yesMint, vault), treasuryNo: ata(noMint, vault),
    daoUsdc: ata(MUSDC, PROTOCOL_DAO), creatorUsdc: authUsdc, position: pda([Buffer.from("position"), vault.toBuffer(), market.toBuffer()]),
    predictProgram: PREDICT_ID, tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).instruction();
  const voteIx = async (a: Keypair) => flowdren.methods.approveTrade().accountsStrict({
    approver: a.publicKey, vault, proposal, vote: pda([Buffer.from("trade-vote"), proposal.toBuffer(), a.publicKey.toBuffer()]), systemProgram: SystemProgram.programId,
  }).instruction();

  await expectFailure("execution blocked before approvals", async () => send("execute", [await execIx(alice)], [alice]), "InvalidProposalState");
  await send("alice approves (1/2)", [await voteIx(alice)], [alice]);
  await expectFailure("execution blocked at 1/2", async () => send("execute", [await execIx(alice)], [alice]), "InvalidProposalState");
  await expectFailure("outsider cannot approve", async () => send("vote", [await voteIx(outsider)], [authority, outsider]), "NotAnApprover");
  await send("bob approves (2/2)", [await voteIx(bob)], [bob]);

  // ── 4. Execution: treasury PDA → PREDICT CPI ────────────────────────────
  console.log("\n4. Execute through PREDICT (CPI, treasury PDA signs)");
  const before = Number((await getAccount(conn, vaultUsdc)).amount);
  await send("bob executes", [await execIx(bob)], [bob]);
  const after = Number((await getAccount(conn, vaultUsdc)).amount);
  const yesAcct = await getAccount(conn, ata(yesMint, vault));
  console.log(`  treasury USDC ${before / 1e6} → ${after / 1e6}; YES held ${Number(yesAcct.amount) / 1e6}; YES account owner ${yesAcct.owner.toBase58()} (vault PDA ${vault.toBase58()})`);
  if (!yesAcct.owner.equals(vault)) throw new Error("YES tokens not owned by treasury PDA");

  // ── 5. Resolution + settlement ──────────────────────────────────────────
  const wait = endTs - Math.floor(Date.now() / 1000) + 5;
  console.log(`\n5. Waiting ${wait}s for market end, then resolve YES and settle`);
  if (wait > 0) await sleep(wait * 1000);
  await send("market authority resolves YES", [await predict.methods.resolveMarket({ yes: {} }).accountsStrict({ signer: authority.publicKey, market }).instruction()], [authority]);
  const pre = Number((await getAccount(conn, vaultUsdc)).amount);
  await send("settle_position (claim_winnings via CPI)", [await flowdren.methods.settlePosition().accountsStrict({
    caller: authority.publicKey, vault, usdcTokenAccount: vaultUsdc, position: pda([Buffer.from("position"), vault.toBuffer(), market.toBuffer()]),
    market, usdcMint: MUSDC, yesMint, noMint, predictVault: pVault, treasuryYes: ata(yesMint, vault), treasuryNo: ata(noMint, vault),
    predictProgram: PREDICT_ID, tokenProgram: TOKEN_PROGRAM_ID,
  }).instruction()], [authority]);
  const post = Number((await getAccount(conn, vaultUsdc)).amount);
  const pos = await flowdren.account.marketPosition.fetch(pda([Buffer.from("position"), vault.toBuffer(), market.toBuffer()]));
  console.log(`  redeemed ${(post - pre) / 1e6} mUSDC; realized PnL ${pos.realizedPnl.toNumber() / 1e6}`);

  // ── 6. Accounting ──────────────────────────────────────────────────────
  await send("report_accounting (fails on-chain if unreconciled)", [await flowdren.methods.reportAccounting().accountsStrict({ vault, usdcTokenAccount: vaultUsdc }).instruction()], [authority]);
  v = await flowdren.account.vault.fetch(vault);
  const ledger = [v.totalDeposited, v.totalDivested, v.totalRedeemed].reduce((s: number, x: BN) => s + x.toNumber(), 0) - v.totalWithdrawn.toNumber() - v.totalInvested.toNumber();
  console.log(`  ledger ${ledger / 1e6} vs token balance ${post / 1e6}; reserved ${v.reserved.toNumber() / 1e6}`);
  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
