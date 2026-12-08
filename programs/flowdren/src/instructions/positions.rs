use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::FlowdrenError;
use crate::events::PositionSettledEvent;
use crate::integrations::predict::{self, MarketView, PredictAccounts};
use crate::state::*;

#[derive(Accounts)]
pub struct SettlePosition<'info> {
    /// Anyone may settle: proceeds can only flow into the treasury.
    pub caller: Signer<'info>,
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
        seeds = [POSITION_SEED, vault.key().as_ref(), market.key().as_ref()],
        bump = position.bump,
        has_one = vault,
        has_one = market,
        has_one = yes_mint,
        has_one = no_mint,
        has_one = treasury_yes,
        has_one = treasury_no
    )]
    pub position: Box<Account<'info, MarketPosition>>,
    /// CHECK: PREDICT market; validated by MarketView::load.
    pub market: UncheckedAccount<'info>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: checked against market.vault.
    #[account(mut)]
    pub predict_vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub treasury_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub treasury_no: Box<Account<'info, TokenAccount>>,
    /// CHECK: address-pinned to the PREDICT program.
    #[account(address = PREDICT_PROGRAM_ID)]
    pub predict_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

/// Redeems a resolved position through PREDICT `claim_winnings`. PREDICT
/// burns every YES/NO token the treasury holds in this market and pays
/// 1 USDC per winning token. Settlement is one-shot (status → Settled), so
/// it cannot be redeemed twice.
pub fn handle_settle_position(mut ctx: Context<SettlePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    require!(a.position.status == PositionStatus::Open, FlowdrenError::PositionSettled);

    let m = MarketView::load(&a.market.to_account_info())?;
    require!(m.resolved, FlowdrenError::MarketNotResolved);
    require_keys_eq!(m.vault, a.predict_vault.key(), FlowdrenError::MarketAccountMismatch);

    let usdc_before = a.usdc_token_account.amount;
    if a.treasury_yes.amount > 0 || a.treasury_no.amount > 0 {
        let authority = a.vault.authority;
        let bump = [a.vault.bump];
        let seeds: &[&[u8]] = &[VAULT_SEED, authority.as_ref(), &bump];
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
        predict::claim_winnings(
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
            &[seeds],
        )?;
        a.usdc_token_account.reload()?;
    }
    let received = a
        .usdc_token_account
        .amount
        .checked_sub(usdc_before)
        .ok_or(FlowdrenError::UnexpectedSpend)?;

    let vault = &mut a.vault;
    vault.total_redeemed = vault.total_redeemed.checked_add(received).ok_or(FlowdrenError::MathOverflow)?;
    let pos = &mut a.position;
    pos.usdc_returned = pos.usdc_returned.checked_add(received).ok_or(FlowdrenError::MathOverflow)?;
    pos.realized_pnl = (pos.usdc_returned as i128 - pos.usdc_invested as i128)
        .try_into()
        .map_err(|_| FlowdrenError::MathOverflow)?;
    pos.status = PositionStatus::Settled;
    pos.settled_at = now;

    emit!(PositionSettledEvent {
        vault: vault.key(),
        market: pos.market,
        usdc_received: received,
        usdc_invested: pos.usdc_invested,
        usdc_returned: pos.usdc_returned,
        realized_pnl: pos.realized_pnl,
    });
    Ok(())
}
