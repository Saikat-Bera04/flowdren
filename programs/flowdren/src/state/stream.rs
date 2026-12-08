use anchor_lang::prelude::*;

use crate::errors::FlowdrenError;

/// Bounded payment stream. PDA seeds: ["stream", vault, recipient].
///
/// `total_amount - total_withdrawn` is held in `vault.reserved` for the
/// stream's whole life. Pausing freezes *withdrawals* only; accrual continues
/// (documented withdrawal-freeze semantics).
#[account]
#[derive(InitSpace)]
pub struct Stream {
    pub vault: Pubkey,
    pub recipient: Pubkey,
    pub rate_per_second: u64,
    pub start_timestamp: i64,
    pub end_timestamp: i64,
    pub total_amount: u64,
    pub total_withdrawn: u64,
    pub paused: bool,
    pub bump: u8,
}

impl Stream {
    pub fn vested_at(&self, now: i64) -> Result<u64> {
        if now <= self.start_timestamp {
            return Ok(0);
        }
        let elapsed = now.min(self.end_timestamp) - self.start_timestamp;
        let vested = self
            .rate_per_second
            .checked_mul(elapsed as u64)
            .ok_or(FlowdrenError::MathOverflow)?;
        Ok(vested.min(self.total_amount))
    }
}
