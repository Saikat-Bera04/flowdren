use anchor_lang::prelude::*;

use crate::constants::MAX_APPROVERS;
use crate::errors::FlowdrenError;

/// Treasury vault. PDA seeds: ["vault", authority].
///
/// Accounting model (all amounts in USDC base units):
///
///   ledger_balance = total_deposited + total_divested + total_redeemed
///                  - total_withdrawn - total_invested
///
/// Every USDC movement in or out of `usdc_token_account` goes through this
/// program and updates exactly one of those counters, so
/// `ledger_balance == usdc_token_account.amount` unless someone transfers
/// USDC in directly (then `amount > ledger_balance`).
///
/// `reserved` is capital committed but not yet spent (pending payouts,
/// remaining stream budgets, open buy proposals). Availability is always
/// computed from the *actual* token balance:
///
///   available = usdc_token_account.amount - reserved
///
/// and every reservation requires `available >= amount`, so two commitments
/// can never claim the same USDC.
#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub authority: Pubkey,
    pub usdc_mint: Pubkey,
    pub usdc_token_account: Pubkey,
    pub total_deposited: u64,
    /// Paid out to recipients (streams + payouts).
    pub total_withdrawn: u64,
    /// USDC spent buying outcome tokens.
    pub total_invested: u64,
    /// USDC received from selling outcome tokens before resolution.
    pub total_divested: u64,
    /// USDC received from settling resolved positions.
    pub total_redeemed: u64,
    /// Committed-but-unspent capital.
    pub reserved: u64,
    pub bump: u8,
    pub token_account_bump: u8,
    pub approvers: [Pubkey; MAX_APPROVERS],
    pub approver_count: u8,
    pub approval_threshold: u8,
    /// Largest amount the authority may move without approvals
    /// (single payouts and stream budgets). Only meaningful when
    /// `approval_threshold > 0`.
    pub payout_threshold: u64,
    /// Per-trade USDC cap for buy proposals.
    pub max_trade_amount: u64,
    /// Incremented whenever approvers or the threshold change. Votes cast
    /// under an older configuration are not counted.
    pub config_version: u32,
    /// Next trade proposal id.
    pub proposal_count: u64,
}

impl Vault {
    pub fn is_approver(&self, key: &Pubkey) -> Option<usize> {
        self.approvers[..self.approver_count as usize]
            .iter()
            .position(|k| k == key)
    }

    pub fn is_member(&self, key: &Pubkey) -> bool {
        *key == self.authority || self.is_approver(key).is_some()
    }

    pub fn ledger_balance(&self) -> Result<u64> {
        let inflow = self
            .total_deposited
            .checked_add(self.total_divested)
            .and_then(|v| v.checked_add(self.total_redeemed))
            .ok_or(FlowdrenError::MathOverflow)?;
        let outflow = self
            .total_withdrawn
            .checked_add(self.total_invested)
            .ok_or(FlowdrenError::MathOverflow)?;
        inflow.checked_sub(outflow).ok_or_else(|| FlowdrenError::MathOverflow.into())
    }

    /// Unreserved USDC, computed from the real token balance.
    pub fn available(&self, token_balance: u64) -> u64 {
        token_balance.saturating_sub(self.reserved)
    }

    /// Reserve `amount` against the real token balance.
    pub fn reserve(&mut self, amount: u64, token_balance: u64) -> Result<()> {
        require!(amount > 0, FlowdrenError::InvalidAmount);
        require!(
            self.available(token_balance) >= amount,
            FlowdrenError::InsufficientBalance
        );
        self.reserved = self
            .reserved
            .checked_add(amount)
            .ok_or(FlowdrenError::MathOverflow)?;
        Ok(())
    }

    pub fn release(&mut self, amount: u64) -> Result<()> {
        self.reserved = self
            .reserved
            .checked_sub(amount)
            .ok_or(FlowdrenError::MathOverflow)?;
        Ok(())
    }

    pub fn record_withdrawal(&mut self, amount: u64) -> Result<()> {
        self.total_withdrawn = self
            .total_withdrawn
            .checked_add(amount)
            .ok_or(FlowdrenError::MathOverflow)?;
        Ok(())
    }

    /// True when the authority must collect approvals to move `amount`.
    pub fn needs_approval(&self, amount: u64) -> bool {
        self.approval_threshold > 0 && amount > self.payout_threshold
    }

    pub fn bump_config(&mut self) {
        self.config_version = self.config_version.wrapping_add(1);
    }
}
