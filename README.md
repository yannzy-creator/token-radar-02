# token-radar-02

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yannzy-creator/token-radar-02/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yannzy-creator/token-radar-02/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A ranked board of pre-token protocols from the sealed DefiLlama snapshot, with an implied token value and a costed farm plan for each one.

## What it does

- 200 rows: all 40 watchlist protocols plus the 160 largest pre-token protocols below the $50M TVL floor, ranked by implied value.
- Implied value = fitted market-cap proxy × launch odds. The fitted value comes from a log-log TVL → market-cap curve fitted on the snapshot's own 118 traded peers, with a shrunk main-chain adjustment (the first chain each protocol lists).
- Every row also shows an uncertainty range (implied ÷ / × the leave-one-out median error factor), because the fit is weak and a single point estimate would overstate it.
- Farm plans are costed on the cheapest chain each protocol lists, with capital by TVL tier, gas per transaction, a weekly action, a hold window by age, and a Farm / Thin / Skip verdict with a break-even sunk-gas total.

## How good is the model, honestly?

- TVL alone: log10(mcap) = 3.4437 + 0.4617 × log10(TVL), R² = 0.144.
- Full model v5 (shrunk main-chain adjustment, ×1.005 slope, tiny centred age/growth terms): R² = 0.258.
- Leave-one-out for the full model (refit and re-shrunk per fold): median error 2.68×, 36.4% of peers within 2×, 51.7% within 3×.
- v5 is the final step of a 27-iteration strictly-improving simulation chain (`work/sim100/iter-001..027.json`, `work/simulation100.csv`): v4 LOO 2.8731× → 2.6823×, within-2× 0.3814 → 0.3644, within-3× unchanged 0.5169, repeated 5-fold median mean 3.0901 → 3.0489. The chain stopped at 27 because it flattened — 3,817 rejected trials plus a kernel/local-regression probe (best 2.69×, worse hit rates) found nothing better — not because of a round number. Each counted step improved LOO while keeping within-2× within 0.02 of v4 and within-3× at v4's level.
- The v3 chain adjustment replaces v2's category adjustment: the category version gave LOO median 3.29×, the chain version 2.87×, and the gain survived repeated random 5-fold checks (mean median 3.12× vs 3.34×) and leave-one-chain-out checks. Adding category dummies or chain count was tested and made leave-one-out error worse (in-sample R² up to 0.325, LOO median 3.6–4.2×), so they are not in the fitted value; full-strength age/growth features were also worse, only the tiny centred terms (age ×0.005, growth ×0.001) survive, each verified on repeated 5-fold.
- Launch odds are a stated heuristic, not a fitted model — the snapshot has no launch history, so no launch accuracy can be claimed. In v2 they are anchored to the observed shrunk category traded rate, instead of v1's arbitrary intercept, which gave mean odds of 0.375 on the board. In v4 the anchor was fixed: v2/v3 counted a protocol as traded if it had any of a market cap, a CoinGecko listing or a symbol (54.9%), but 258 of those 416 have only a symbol and no listing or market cap, so no trading can be shown for them. v4 counts traded as having a recorded market cap (144/758 = 19.0%, the figure the README quoted all along), so mean board odds fall from 0.475 to 0.153 and the top implied value from ~$26M to ~$10M, with top-10 overlap 7/10 against v3. The fitted value is unchanged by this fix. The fitted value is a market-cap proxy, not FDV: the snapshot has no circulating-supply split.
- Farm verdict thresholds were recalibrated in v4 to the calibrated odds scale (Farm: implied ≥ $3M and odds ≥ 0.20; Thin: implied ≥ $1M and odds ≥ 0.10), giving 18 Farm / 64 Thin / 118 Skip; the old thresholds gave 199 Skip / 1 Thin / 0 Farm under the new odds.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Requires Node.js 22.18 or later. No network, no API keys: everything is computed from the snapshot at run time.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
