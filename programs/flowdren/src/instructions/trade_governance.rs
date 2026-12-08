use anchor_lang::prelude::*;
use anchor_spl::token::TokenAccount;

use crate::constants::*;
use crate::errors::FlowdrenError;
use crate::events::*;
use crate::integrations::predict::MarketView;
use crate::state::*;

// ─── create_trade_proposal ──────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct TradeProposalArgs {
    pub action: TradeAction,
    pub side: OutcomeSide,
    pub amount: u64,
    pub min_output: u64,
    pub ttl_seconds: i64,
    pub rationale: String,
}

#[derive(Accounts)]
pub struct CreateTradeProposal<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.authority.as_ref()],
        bump = vault.bump,
        has_one = usdc_token_account
    )]
    pub vault: Box<Account<'info, Vault>>,
    pub usdc_token_account: Box<Account<'info, TokenAccount>>,
    /// CHECK: validated as a PREDICT Market by MarketView::load (owner, size, discriminator).
    pub market: UncheckedAccount<'info>,
    #[account(
        init,
        payer = proposer,
        space = 8 + TradeProposal::INIT_SPACE,
        seeds = [TRADE_SEED, vault.key().as_ref(), &vault.proposal_count.to_le_bytes()],
        bump
    )]
    pub proposal: Box<Account<'info, TradeProposal>>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_trade_proposal(
    ctx: Context<CreateTradeProposal>,
    args: TradeProposalArgs,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.vault;
    require!(vault.is_member(&ctx.accounts.proposer.key()), FlowdrenError::NotAMember);
    require!(vault.approval_threshold >= 1, FlowdrenError::ThresholdNotConfigured);
    require!(args.amount > 0, FlowdrenError::InvalidAmount);
    require!(args.min_output > 0, FlowdrenError::InvalidAmount);
    require!(
        (MIN_PROPOSAL_TTL..=MAX_PROPOSAL_TTL).contains(&args.ttl_seconds),
        FlowdrenError::InvalidTtl
    );
    require!(args.rationale.len() <= MAX_RATIONALE_LEN, FlowdrenError::RationaleTooLong);

    let market = MarketView::load(&ctx.accounts.market.to_account_info())?;
    require_keys_eq!(market.collateral_mint, vault.usdc_mint, FlowdrenError::MarketCollateralMismatch);
    require!(!market.resolved, FlowdrenError::MarketResolved);
    require!(market.end_ts > now, FlowdrenError::MarketExpired);
    let expires_at = (now + args.ttl_seconds).min(market.end_ts);

    if args.action == TradeAction::Buy {
        require!(args.amount <= vault.max_trade_amount, FlowdrenError::ExceedsTradeLimit);
        vault.reserve(args.amount, ctx.accounts.usdc_token_account.amount)?;
    }

    let id = vault.proposal_count;
    vault.proposal_count = id.checked_add(1).ok_or(FlowdrenError::MathOverflow)?;

    let p = &mut ctx.accounts.proposal;
    p.vault = vault.key();
    p.proposal_id = id;
    p.proposer = ctx.accounts.proposer.key();
    p.market = ctx.accounts.market.key();
    p.action = args.action;
    p.side = args.side;
    p.amount = args.amount;
    p.min_output = args.min_output;
    p.rationale = args.rationale;
    p.approvals = 0;
    p.rejections = 0;
    p.required_approvals = vault.approval_threshold;
    p.config_version = vault.config_version;
    p.status = ProposalStatus::Pending;
    p.created_at = now;
    p.expires_at = expires_at;
    p.executed_at = 0;
    p.input_spent = 0;
    p.output_received = 0;
    p.bump = ctx.bumps.proposal;

    emit!(TradeProposed {
        vault: vault.key(),
        proposal: p.key(),
        proposal_id: id,
        proposer: p.proposer,
        market: p.market,
        action: p.action,
        side: p.side,
        amount: p.amount,
        min_output: p.min_output,
        expires_at,
    });
    Ok(())
}

// ─── approve_trade / reject_trade ───────────────────────────────────────────

#[derive(Accounts)]
pub struct VoteTrade<'info> {
    #[account(mut)]
    pub approver: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.authority.as_ref()],
        bump = vault.bump
    )]
    pub vault: Box<Account<'info, Vault>>,
    #[account(
        mut,
        seeds = [TRADE_SEED, vault.key().as_ref(), &proposal.proposal_id.to_le_bytes()],
        bump = proposal.bump,
        has_one = vault
    )]
    pub proposal: Box<Account<'info, TradeProposal>>,
    /// `init` fails if this approver already voted: no double votes.
    #[account(
        init,
        payer = approver,
        space = 8 + TradeApproval::INIT_SPACE,
        seeds = [TRADE_VOTE_SEED, proposal.key().as_ref(), approver.key().as_ref()],
        bump
    )]
    pub vote: Box<Account<'info, TradeApproval>>,
    pub system_program: Program<'info, System>,
}

fn vote(ctx: Context<VoteTrade>, approve: bool) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.vault;
    let p = &mut ctx.accounts.proposal;
    require!(vault.is_approver(&ctx.accounts.approver.key()).is_some(), FlowdrenError::NotAnApprover);
    require!(p.status == ProposalStatus::Pending, FlowdrenError::InvalidProposalState);
    require!(now < p.expires_at, FlowdrenError::ProposalExpired);
    require!(p.config_version == vault.config_version, FlowdrenError::StaleConfiguration);

    let v = &mut ctx.accounts.vote;
    v.proposal = p.key();
    v.approver = ctx.accounts.approver.key();
    v.approve = approve;
    v.voted_at = now;
    v.bump = ctx.bumps.vote;

    let mut released = 0;
    if approve {
        p.approvals += 1;
        if p.approvals >= p.required_approvals {
            p.status = ProposalStatus::Approved;
        }
    } else {
        p.rejections += 1;
        // Rejected once the threshold can no longer be reached.
        let remaining = vault.approver_count.saturating_sub(p.rejections);
        if remaining < p.required_approvals {
            p.status = ProposalStatus::Rejected;
            released = p.reserved_amount();
            vault.release(released)?;
        }
    }

    emit!(TradeVoted {
        proposal: p.key(),
        approver: v.approver,
        approve,
        approvals: p.approvals,
        rejections: p.rejections,
        status: p.status,
    });
    if p.status == ProposalStatus::Rejected {
        emit!(TradeClosed { proposal: p.key(), status: p.status, released });
    }
    Ok(())
}

pub fn handle_approve_trade(ctx: Context<VoteTrade>) -> Result<()> {
    vote(ctx, true)
}

pub fn handle_reject_trade(ctx: Context<VoteTrade>) -> Result<()> {
    vote(ctx, false)
}

// ─── cancel_trade / expire_trade ────────────────────────────────────────────

#[derive(Accounts)]
pub struct CloseTrade<'info> {
    pub caller: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.authority.as_ref()],
        bump = vault.bump
    )]
    pub vault: Box<Account<'info, Vault>>,
    #[account(
        mut,
        seeds = [TRADE_SEED, vault.key().as_ref(), &proposal.proposal_id.to_le_bytes()],
        bump = proposal.bump,
        has_one = vault
    )]
    pub proposal: Box<Account<'info, TradeProposal>>,
}

fn close(ctx: Context<CloseTrade>, status: ProposalStatus) -> Result<()> {
    let p = &mut ctx.accounts.proposal;
    require!(p.is_open(), FlowdrenError::InvalidProposalState);
    let released = p.reserved_amount();
    ctx.accounts.vault.release(released)?;
    p.status = status;
    emit!(TradeClosed { proposal: p.key(), status, released });
    Ok(())
}

/// Proposer or vault authority withdraws an unexecuted proposal.
pub fn handle_cancel_trade(ctx: Context<CloseTrade>) -> Result<()> {
    let caller = ctx.accounts.caller.key();
    require!(
        caller == ctx.accounts.proposal.proposer || caller == ctx.accounts.vault.authority,
        FlowdrenError::Unauthorized
    );
    close(ctx, ProposalStatus::Cancelled)
}

/// Anyone may mark an expired proposal and free its reserved capital.
pub fn handle_expire_trade(ctx: Context<CloseTrade>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(now >= ctx.accounts.proposal.expires_at, FlowdrenError::ProposalNotExpired);
    close(ctx, ProposalStatus::Expired)
}
