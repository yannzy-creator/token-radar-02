# Token Radar v1 — radar-2-loglog-shrinkage

Free entry for make.fun `token-radar-01` ($1,325 USDC on Solana, 10 places,
1st $1,000; closes 2026-12-14 10:00 UTC / 18:00 CST).

## What it is

A ranked board of pre-token protocols from the sealed DefiLlama snapshot
(`input/snapshot.json`, as_of 2026-11-14, 758 protocols, floor $50M):
40 watchlist rows + 160 early rows below the floor = 200 rows, plus 24
live-token protocols set aside with their market caps.

## Model (all computed from the snapshot at run time)

- Fitted curve on 118 traded peers (mcap > 0, not CEX, not a versioned pool):
  `log10(mcap) = 3.4437 + 0.4617 * log10(TVL)`, R² = 0.144.
- Category shrinkage: category median log10(mcap/TVL), shrunk with weight
  n/(n+8) to the global median, adjustment halved and capped at ±0.30 dex.
- Launch odds are a **stated heuristic, not a fitted model** (the snapshot has
  no launch history): sigmoid of size, shrunk category traded-rate, 7d growth
  and age, clipped to 0.05–0.90.
- `implied = fitted value × launch odds` (fitted value and odds are rounded
  first, so the dashboard recomputes exactly the number board.json carries).

## Honest validation (shown on the dashboard's first screen)

Leave-one-out on the 118 peers: median error **3.33×**, 34.7% within 2×,
44.9% within 3×. That is a weak fit — TVL alone explains little of a token's
market cap. The fitted value is a market-cap proxy, not FDV (the snapshot has
no supply split). Treat every implied value as a rough ranking, not a price.

## Farm plans

Six steps per protocol, costed from its own category, first chain and age:
capital by TVL tier ($50/$100/$150/$250, recoverable), gas per transaction
estimated by chain (Ethereum ~$6, Solana ~$0.05, Base/Arbitrum/Optimism/
Avalanche ~$0.50, BSC ~$0.30, Polygon ~$0.10, other ~$2), a weekly action and
a hold window. Verdict Farm / Thin / Skip with a break-even: only sunk gas
counts as cost, so the farm breaks even only if the eventual airdrop exceeds
that gas total.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Node 22.18+ required (built and verified on Node v24.22.1). No network at
run time; the dashboard is a static page that reads `out/data.js`.

## Files

- `main.ts` — entry point; writes `board.json`, `data.js`, `dashboard/`,
  `screenshots/`, `dossier.json` to the output directory.
- `lib/model.ts` — the model, the board builder and the gate (`boardIssue`).
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.
- `dashboard/` — offline static page (board, filters, per-protocol detail).
- `screenshots/` — 1-board, 2-detail, 3-filtered, rendered from this dashboard.
- `out/` — the program's own run output (board, data, dashboard, dossier).

## Status

Local v1 only. NOT submitted, NOT registered for payout. Submission still
needs: a public GitHub repository created after 2026-11-14 (GitHub access not
yet verified), the transcripts bundle, and the payout wallet address at claim
time. No wallet is connected and no address is stored in this repository.
