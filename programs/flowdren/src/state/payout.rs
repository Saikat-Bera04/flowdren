use anchor_lang::prelude::*;

/// One-time payout. PDA seeds: ["pending-payout", vault, payout_id].
/// While unexecuted, `amount` is held in `vault.reserved`.
#[account]
#[derive(InitSpace)]
pub struct PendingPayout {
    pub vault: Pubkey,
    pub recipient: Pubkey,
    pub amount: u64,
    pub payout_id: u64,
    pub execute_after: i64,
    pub approved_mask: u8,
    /// Approvals needed (snapshot at creation; 0 = time-locked only).
    pub required_approvals: u8,
    pub config_version: u32,
    pub executed: bool,
    pub cancelled: bool,
    pub bump: u8,
}
