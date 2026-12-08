use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum PositionStatus {
    Open,
    Settled,
}

/// The treasury's exposure to one PREDICT market. PDA seeds: ["position", vault, market].
///
/// Outcome tokens themselves sit in associated token accounts owned by the
/// vault PDA; those balances are the source of truth for holdings. The
/// counters here are cumulative flows measured from balance deltas.
#[account]
#[derive(InitSpace)]
pub struct MarketPosition {
    pub vault: Pubkey,
    pub market: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    pub treasury_yes: Pubkey,
    pub treasury_no: Pubkey,
    pub usdc_invested: u64,
    pub usdc_returned: u64,
    pub yes_bought: u64,
    pub no_bought: u64,
    pub yes_sold: u64,
    pub no_sold: u64,
    pub trade_count: u32,
    pub status: PositionStatus,
    /// usdc_returned - usdc_invested; only set once settled.
    pub realized_pnl: i64,
    pub opened_at: i64,
    pub settled_at: i64,
    pub bump: u8,
}
