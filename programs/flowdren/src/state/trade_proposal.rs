use anchor_lang::prelude::*;

use crate::constants::MAX_RATIONALE_LEN;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum OutcomeSide {
    Yes,
    No,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum TradeAction {
    /// Spend `amount` USDC (gross, incl. PREDICT's 2% fee) for at least
    /// `min_output` outcome tokens.
    Buy,
    /// Sell `amount` outcome tokens for at least `min_output` USDC (net).
    Sell,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum ProposalStatus {
    Pending,
    Approved,
    Rejected,
    Executed,
    Cancelled,
    Expired,
}

/// Governed trade on a PREDICT market. PDA seeds: ["trade", vault, proposal_id].
#[account]
#[derive(InitSpace)]
pub struct TradeProposal {
    pub vault: Pubkey,
    pub proposal_id: u64,
    pub proposer: Pubkey,
    pub market: Pubkey,
    pub action: TradeAction,
    pub side: OutcomeSide,
    pub amount: u64,
    pub min_output: u64,
    #[max_len(MAX_RATIONALE_LEN)]
    pub rationale: String,
    pub approvals: u8,
    pub rejections: u8,
    /// Threshold snapshot at creation.
    pub required_approvals: u8,
    pub config_version: u32,
    pub status: ProposalStatus,
    pub created_at: i64,
    pub expires_at: i64,
    pub executed_at: i64,
    /// Actual amounts measured from token-balance deltas at execution.
    pub input_spent: u64,
    pub output_received: u64,
    pub bump: u8,
}

impl TradeProposal {
    pub fn is_open(&self) -> bool {
        matches!(self.status, ProposalStatus::Pending | ProposalStatus::Approved)
    }

    /// USDC this proposal holds in `vault.reserved` while open.
    pub fn reserved_amount(&self) -> u64 {
        match self.action {
            TradeAction::Buy => self.amount,
            TradeAction::Sell => 0,
        }
    }
}
