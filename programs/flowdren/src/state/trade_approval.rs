use anchor_lang::prelude::*;

/// One approver's vote on one proposal. PDA seeds: ["trade-vote", proposal, approver].
/// The PDA's existence is what prevents double voting.
#[account]
#[derive(InitSpace)]
pub struct TradeApproval {
    pub proposal: Pubkey,
    pub approver: Pubkey,
    pub approve: bool,
    pub voted_at: i64,
    pub bump: u8,
}
