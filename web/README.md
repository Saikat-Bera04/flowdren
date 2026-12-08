# Flowdren web app

This is a Next.js (App Router) app. `/` is the landing page and `/app` is the treasury app. Everything shown is read from Solana; there is no simulated or demo state.

```bash
cp .env.example .env.local
npm install
npm run dev      # http://localhost:3000
npm run build    # production build + TypeScript
```

## Pages

| Route | Contents |
|---|---|
| `/app` | Overview: balances, available and reserved capital, reconciliation, open proposals, active positions |
| `/app/treasury` | Ledger breakdown, deposits, creating a treasury |
| `/app/markets` | Open PREDICT markets (official IDL, SDK pricing) and the propose-trade form |
| `/app/proposals` | All proposals; approve, reject, execute, cancel, release expired |
| `/app/approvals` | Proposals awaiting the connected approver's vote |
| `/app/portfolio` | Outcome-token holdings, invested and returned USDC, realized and estimated PnL, redemption |
| `/app/activity` | Vault transactions with Flowdren events decoded |
| `/app/settings` | Governance configuration and authority actions |

## Code

| Path | Purpose |
|---|---|
| `lib/flowdren.ts` | PDAs, account reads, event decoding and instruction builders |
| `lib/predict.ts` | PREDICT market reads and quotes |
| `components/app/tx.tsx` | Transaction lifecycle: simulate, sign, send, confirm |
| `components/app/treasury.tsx` | Selected treasury state |

After changing the program, run `npm run build` at the repo root. It also refreshes `lib/idl/`.

## How values are labelled

- **Exact:** balances, flows, and realized PnL.
- **"est.":** open-position values and quotes. They come from PREDICT's spot curve and are never written to accounting.
- **"Unavailable":** anything that cannot be computed reliably is shown this way, not invented.
