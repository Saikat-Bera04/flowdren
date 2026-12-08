use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::FlowdrenError;
use crate::events::TradeExecuted;
use crate::integrations::predict::{self, MarketView, PredictAccounts, SwapDirection};
use crate::state::*;

#[derive(Accounts)]
pub struct ExecuteTrade<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.authority.as_ref()],
        bump = vault.bump,
        has_one = usdc_token_account,
        has_one = usdc_mint
    )]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub usdc_token_account: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [TRADE_SEED, vault.key().as_ref(), &proposal.proposal_id.to_le_bytes()],
        bump = proposal.bump,
        has_one = vault,
        has_one = market
    )]
    pub proposal: Box<Account<'info, TradeProposal>>,
    /// CHECK: PREDICT market; validated by MarketView::load and by PREDICT itself.
    #[account(mut)]
    pub market: UncheckedAccount<'info>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: PREDICT's collateral vault; checked against market.vault.
    #[account(mut)]
    pub predict_vault: UncheckedAccount<'info>,
    /// Treasury-owned outcome token accounts (ATAs of the vault PDA).
    #[account(
        init_if_needed,
        payer = executor,
        associated_token::mint = yes_mint,
        associated_token::authority = vault
    )]
    pub treasury_yes: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = executor,
        associated_token::mint = no_mint,
        associated_token::authority = vault
    )]
    pub treasury_no: Box<Account<'info, TokenAccount>>,
    /// CHECK: PREDICT's protocol-DAO fee account; PREDICT enforces owner + mint.
    #[account(mut)]
    pub dao_usdc: UncheckedAccount<'info>,
    /// CHECK: market creator's fee account; PREDICT enforces owner == market.authority.
    #[account(mut)]
    pub creator_usdc: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = executor,
        space = 8 + MarketPosition::INIT_SPACE,
        seeds = [POSITION_SEED, vault.key().as_ref(), market.key().as_ref()],
        bump
    )]
    pub position: Box<Account<'info, MarketPosition>>,
    /// CHECK: address-pinned to the PREDICT program.
    #[account(address = PREDICT_PROGRAM_ID)]
    pub predict_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_execute_trade(mut ctx: Context<ExecuteTrade>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;

    // ── Governance gate (all on-chain) ─────────────────────────────────────
    require!(a.vault.is_member(&a.executor.key()), FlowdrenError::NotAMember);
    let p = &a.proposal;
    require!(p.status == ProposalStatus::Approved, FlowdrenError::InvalidProposalState);
    require!(p.approvals >= p.required_approvals, FlowdrenError::InsufficientApprovals);
    require!(now < p.expires_at, FlowdrenError::ProposalExpired);
    require!(p.config_version == a.vault.config_version, FlowdrenError::StaleConfiguration);
    let (action, side, amount, min_output) = (p.action, p.side, p.amount, p.min_output);
    if action == TradeAction::Buy {
        require!(amount <= a.vault.max_trade_amount, FlowdrenError::ExceedsTradeLimit);
    }

    // ── Market checks ──────────────────────────────────────────────────────
    let m = MarketView::load(&a.market.to_account_info())?;
    require_keys_eq!(m.collateral_mint, a.vault.usdc_mint, FlowdrenError::MarketCollateralMismatch);
    require_keys_eq!(m.yes_mint, a.yes_mint.key(), FlowdrenError::MarketAccountMismatch);
    require_keys_eq!(m.no_mint, a.no_mint.key(), FlowdrenError::MarketAccountMismatch);
    require_keys_eq!(m.vault, a.predict_vault.key(), FlowdrenError::MarketAccountMismatch);
    require!(!m.resolved, FlowdrenError::MarketResolved);
    require!(m.end_ts > now, FlowdrenError::MarketExpired);

    // ── Position bookkeeping account ───────────────────────────────────────
    let pos = &mut a.position;
    if pos.vault == Pubkey::default() {
        pos.vault = a.vault.key();
        pos.market = a.market.key();
        pos.yes_mint = m.yes_mint;
        pos.no_mint = m.no_mint;
        pos.treasury_yes = a.treasury_yes.key();
        pos.treasury_no = a.treasury_no.key();
        pos.status = PositionStatus::Open;
        pos.opened_at = now;
        pos.bump = ctx.bumps.position;
    }
    require!(pos.status == PositionStatus::Open, FlowdrenError::PositionSettled);

    // ── Pre-trade balances ─────────────────────────────────────────────────
    let side_balance = |yes: &TokenAccount, no: &TokenAccount| match side {
        OutcomeSide::Yes => yes.amount,
        OutcomeSide::No => no.amount,
    };
    let usdc_before = a.usdc_token_account.amount;
    let tokens_before = side_balance(&a.treasury_yes, &a.treasury_no);
    if action == TradeAction::Buy {
        // The proposal's own reservation covers it; sanity-check the balance.
        require!(usdc_before >= amount, FlowdrenError::InsufficientBalance);
    }

    // ── CPI into PREDICT, signed by the treasury PDA ───────────────────────
    let authority = a.vault.authority;
    let bump = [a.vault.bump];
    let seeds: &[&[u8]] = &[VAULT_SEED, authority.as_ref(), &bump];
    let direction = match action {
        TradeAction::Buy => SwapDirection::buy(side),
        TradeAction::Sell => SwapDirection::sell(side),
    };
    {
        let predict_program = a.predict_program.to_account_info();
        let treasury = a.vault.to_account_info();
        let market = a.market.to_account_info();
        let collateral_mint = a.usdc_mint.to_account_info();
        let yes_mint = a.yes_mint.to_account_info();
        let no_mint = a.no_mint.to_account_info();
        let predict_vault = a.predict_vault.to_account_info();
        let treasury_usdc = a.usdc_token_account.to_account_info();
        let treasury_yes = a.treasury_yes.to_account_info();
        let treasury_no = a.treasury_no.to_account_info();
        let token_program = a.token_program.to_account_info();
        predict::swap(
            &PredictAccounts {
                predict_program: &predict_program,
                treasury: &treasury,
                market: &market,
                collateral_mint: &collateral_mint,
                yes_mint: &yes_mint,
                no_mint: &no_mint,
                predict_vault: &predict_vault,
                treasury_usdc: &treasury_usdc,
                treasury_yes: &treasury_yes,
                treasury_no: &treasury_no,
                token_program: &token_program,
            },
            &a.dao_usdc.to_account_info(),
            &a.creator_usdc.to_account_info(),
            direction,
            amount,
            min_output,
            &[seeds],
        )?;
    }

    // ── Measure what actually happened ─────────────────────────────────────
    a.usdc_token_account.reload()?;
    a.treasury_yes.reload()?;
    a.treasury_no.reload()?;
    let usdc_after = a.usdc_token_account.amount;
    let tokens_after = side_balance(&a.treasury_yes, &a.treasury_no);

    let (input_spent, output_received) = match action {
        TradeAction::Buy => {
            let spent = usdc_before.checked_sub(usdc_after).ok_or(FlowdrenError::UnexpectedSpend)?;
            require!(spent == amount, FlowdrenError::UnexpectedSpend);
            let got = tokens_after.checked_sub(tokens_before).ok_or(FlowdrenError::MathOverflow)?;
            require!(got >= min_output, FlowdrenError::SlippageExceeded);
            (spent, got)
        }
        TradeAction::Sell => {
            let burned = tokens_before.checked_sub(tokens_after).ok_or(FlowdrenError::UnexpectedSpend)?;
            require!(burned == amount, FlowdrenError::UnexpectedSpend);
            let got = usdc_after.checked_sub(usdc_before).ok_or(FlowdrenError::MathOverflow)?;
            require!(got >= min_output, FlowdrenError::SlippageExceeded);
            (burned, got)
        }
    };

    // ── Accounting ─────────────────────────────────────────────────────────
    let vault = &mut a.vault;
    let pos = &mut a.position;
    match action {
        TradeAction::Buy => {
            vault.release(amount)?;
            vault.total_invested = vault.total_invested.checked_add(input_spent).ok_or(FlowdrenError::MathOverflow)?;
            pos.usdc_invested = pos.usdc_invested.checked_add(input_spent).ok_or(FlowdrenError::MathOverflow)?;
            match side {
                OutcomeSide::Yes => pos.yes_bought = pos.yes_bought.checked_add(output_received).ok_or(FlowdrenError::MathOverflow)?,
                OutcomeSide::No => pos.no_bought = pos.no_bought.checked_add(output_received).ok_or(FlowdrenError::MathOverflow)?,
            }
        }
        TradeAction::Sell => {
            vault.total_divested = vault.total_divested.checked_add(output_received).ok_or(FlowdrenError::MathOverflow)?;
            pos.usdc_returned = pos.usdc_returned.checked_add(output_received).ok_or(FlowdrenError::MathOverflow)?;
            match side {
                OutcomeSide::Yes => pos.yes_sold = pos.yes_sold.checked_add(input_spent).ok_or(FlowdrenError::MathOverflow)?,
                OutcomeSide::No => pos.no_sold = pos.no_sold.checked_add(input_spent).ok_or(FlowdrenError::MathOverflow)?,
            }
        }
    }
    pos.trade_count += 1;

    let p = &mut a.proposal;
    p.status = ProposalStatus::Executed;
    p.executed_at = now;
    p.input_spent = input_spent;
    p.output_received = output_received;

    emit!(TradeExecuted {
        vault: vault.key(),
        proposal: p.key(),
        market: p.market,
        action,
        side,
        input_spent,
        output_received,
        executor: a.executor.key(),
    });
    Ok(())
}
