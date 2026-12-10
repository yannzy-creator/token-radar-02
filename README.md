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
- Full model (with the shrunk main-chain adjustment): R² = 0.210.
- Leave-one-out for the full model (refit and re-shrunk per fold): median error 2.87×, ~38% of peers within 2×, ~52% within 3×.
- The v3 chain adjustment replaces v2's category adjustment: the category version gave LOO median 3.29×, the chain version 2.87×, and the gain survived repeated random 5-fold checks (mean median 3.12× vs 3.34×) and leave-one-chain-out checks. Adding category dummies, age, growth or chain count was tested and made leave-one-out error worse (in-sample R² up to 0.325, LOO median 3.6–4.2×), so they are not in the fitted value.
- Launch odds are a stated heuristic, not a fitted model — the snapshot has no launch history, so no launch accuracy can be claimed. In v2 they are anchored to the observed shrunk category traded rate (only 19.0% of snapshot protocols trade at all), instead of v1's arbitrary intercept, which gave mean odds of 0.375 on the board. The fitted value is a market-cap proxy, not FDV: the snapshot has no circulating-supply split.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Requires Node.js 22.18 or later. No network, no API keys: everything is computed from the snapshot at run time.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
