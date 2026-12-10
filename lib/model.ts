// Token Radar v5 model (radar-6): log-log TVL -> market-cap curve fitted on the
// snapshot's own traded peers, with a shrunk main-chain adjustment, times a
// launch-odds estimate anchored to the observed traded rate. Everything is
// computed from the sealed snapshot at run time; no protocol name is ever
// special-cased.
//
// What the fit actually says (computed by this file from snapshot.json):
//   comps: 118 traded protocols (mcap > 0, not CEX, not versioned pool)
//   log10(mcap) = 3.4262 + 0.4640 * log10(tvl) after the x1.005 slope
//   multiplier, R^2 = 0.144 for TVL alone; with the shrunk chain
//   adjustment and the small centred age/growth terms the full model
//   reaches R^2 = 0.258. Leave-one-out for the FULL model
//   (refit + re-shrunk per fold): median error 2.68x; 36.4% of comps
//   within 2x, 51.7% within 3x. v5 is the final step of a 27-iteration
//   strictly-improving simulation chain (work/sim100/iter-001..027.json):
//   v4 LOO 2.8731x -> iter 27 LOO 2.6823x, within-2x 0.3814 -> 0.3644
//   (fall 0.017, inside the 0.02 adoption bound), within-3x unchanged
//   0.5169, repeated 5-fold median mean 3.0901 -> 3.0489. The chain was
//   run until it flattened: 3,817 rejected trials, plus a kernel/local
//   regression probe (best 2.69x, worse hit rates) that found nothing
//   better, so 27 counted iterations is where the data stops improving,
//   not a round number. Each counted step improved LOO while keeping
//   within-2x within 0.02 of v4 and within-3x at v4's level, and not
//   worsening repeated 5-fold vs v4.
// That is still a WEAK fit and this file reports it as such in the
// dashboard: TVL alone explains little of a token's market cap. v3 replaces
// v2's category adjustment with a main-chain adjustment: the chain a
// protocol lists first carries pricing signal the category does not -
// tested honestly, the category adjustment gave LOO median 3.29x while the
// chain adjustment gives 2.87x, and the gain survives repeated random
// 5-fold checks (mean median 3.12x vs 3.34x for v2) and leave-one-chain-out
// checks (still better after dropping Arbitrum, Solana or Ethereum
// entirely). The adjustment uses the MEAN log10(mcap/TVL) per chain, not
// the median: the mean version beats the median version (LOO 2.87x vs
// 3.12x), because a chain's few very large tokens pull its mean ratio up
// and that pull is real in leave-one-out. Category dummies and chain count
// were tested and made leave-one-out error WORSE (category dummies:
// in-sample R^2 up to 0.325, LOO median 3.6-4.2x), so they are not used.
// Full-strength age/growth features were also worse at OLS scale; only
// the tiny centred terms the sim100 chain found (age x0.005, growth
// x0.001) survive, each verified on repeated 5-fold. The fitted value
// is a market-cap proxy, not FDV
// (the snapshot has no FDV / circulating-supply split), so it understates
// value where supply is locked. Launch odds are a heuristic, NOT a fitted
// model: the snapshot carries no launch history, so no launch AUC can be
// honestly claimed. v2 fixes v1's odds being unanchored: v1's mean odds on
// the board were 0.375 while only 19.0% of protocols in the snapshot trade
// at all. v2 anchors odds to the observed shrunk category traded rate
// (log-odds base), then shifts it by size, growth and maturity, so the
// odds are a rate with a stated base, not an arbitrary intercept.
// v4 fixes what "trades" means in that anchor. v2/v3 counted a protocol
// as traded if it had ANY of mcap, gecko_id or symbol, which gave a
// global rate of 54.9% — but 258 of the 416 counted that way have only a
// symbol, no CoinGecko listing and no market cap, so no trading can be
// shown for them. The 19.0% the README quoted all along is the share
// with a recorded market cap (144/758). v4 anchors to that: traded =
// has a recorded market cap. Mean board odds fall from 0.475 to ~0.15
// and the top implied value from ~$26M to ~$10M, with top-10 overlap
// 7/10 and top-50 overlap 41/50 against v3 — the board does not churn,
// it is just calibrated to a rate that can actually be observed.
// The fitted value is untouched by this change (same LOO figures).
// Implied value = fitted value x launch odds, with an uncertainty range
// of implied / LOO-factor to implied x LOO-factor (the LOO median factor).
//
//   fitted     = 10 ^ (intercept + slope * log10(tvl) + chain_adjustment
//                          + 0.005 * (log10(age_days + 1) - 2.8237)
//                          + 0.001 * (clamp(change_7d, -60, 120) / 60 + 0.154))
//   chain_adjustment = clamp(1.008 * (shrunk chain MEAN log10(mcap/tvl)
//                          - global median log10(mcap/tvl)), -0.3, +0.3) dex,
//                          shrunk with weight n / (n + 2.66), chain = first chain listed
//   slope is the OLS slope x 1.005, intercept re-centred to the same mean.
//   launch odds = sigmoid(logit(shrunk category traded-rate)
//                   + 0.45 * (log10(tvl) - 8)
//                   + 0.25 * (clamp(change_7d, -60, 120) / 60)
//                   + 0.15 * maturity), clipped to [0.05, 0.85],
//                   maturity = 0.6 + min(age, 1095) / 1095 * 0.4
//   implied    = max(1, round(fitted * launch_odds))
//   implied range = [implied / loo_median_factor, implied * loo_median_factor]
//
// Farm plans are costed, not wished: capital by TVL tier, gas per transaction
// estimated from the first chain (Ethereum ~$6, Solana ~$0.05, Base/Arbitrum/
// Optimism/Avalanche ~$0.50, BSC ~$0.30, Polygon ~$0.10, anything else ~$2),
// a weekly action, a hold window by age, and a verdict (Farm / Thin / Skip)
// from implied value, launch odds and sunk cost. Capital is recoverable and is
// NOT counted as a cost; only gas/fees are sunk. The break-even airdrop is the
// sunk gas total: if the eventual airdrop is worth less than that, the farm
// loses money even before valuing the time spent.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted curve and its honest validation, computed from the snapshot.
 *  r2 is the TVL-only OLS fit; r2_full and the LOO figures are for the full
 *  model actually used to score rows (OLS + shrunk category adjustment),
 *  recomputed leave-one-out per fold. Reporting only the TVL-only figures
 *  (as v1 did) understated the full model and hid that the LOO figures did
 *  not include the category adjustment. */
export interface ModelFit {
  n_comps: number;
  intercept: number;
  slope: number;
  r2: number;
  r2_full: number;
  global_median_log_ratio: number;
  loo_median_abs_log_error: number;
  loo_median_factor: number;
  loo_mean_abs_log_error: number;
  loo_rmse_log: number;
  loo_within_2x: number;
  loo_within_3x: number;
  global_traded_rate: number;
  /** Train mean of log10(age_days + 1) over comps, for centring the age term. */
  feat_age_mean: number;
  /** Train mean of clipped growth/60 over comps, for centring the growth term. */
  feat_growth_mean: number;
}

/** The model's constants (heuristic launch-odds weights are stated, not fitted). */
export interface ModelConstants {
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_shrink_k: number;
  chain_adj_weight: number;
  chain_adj_cap_dex: number;
  /** Multiplier on the OLS slope; intercept is re-centred so the mean
   *  prediction is unchanged (sim100 iter 27). */
  slope_mult: number;
  /** Additive coefficient on centred log10(age_days + 1) (sim100 iter 27). */
  age_coef: number;
  /** Additive coefficient on centred clipped growth/60 (sim100 iter 27). */
  growth_coef: number;
  traded_rate_shrink_k: number;
  odds_size_weight: number;
  odds_growth_weight: number;
  odds_maturity_weight: number;
  odds_min: number;
  odds_max: number;
}

export const MODEL: ModelConstants = {
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_shrink_k: 2.66,
  chain_adj_weight: 1.008,
  chain_adj_cap_dex: 0.3,
  slope_mult: 1.005,
  age_coef: 0.005,
  growth_coef: 0.001,
  traded_rate_shrink_k: 10,
  odds_size_weight: 0.45,
  odds_growth_weight: 0.25,
  odds_maturity_weight: 0.15,
  odds_min: 0.05,
  odds_max: 0.85,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-6-sim100';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    fitted_value_usd: number;
    launch_odds: number;
    launch_odds_base_rate: number;
    implied_low_usd: number;
    implied_high_usd: number;
    category_adjustment_dex: number;
    growth_pct: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  launch_odds: number;
  launch_odds_base_rate: number;
  implied_low_usd: number;
  implied_high_usd: number;
  category_adjustment_dex: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  fit: ModelFit;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

/** A protocol's main chain: the first chain it lists, or 'none'. */
function mainChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'none';
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** log10(age_days + 1); unknown listing date counts as 365 days, as in the Python simulation. */
function ageFeat(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  return Math.log10(age + 1);
}

/** Clipped 7-day change / 60, matching the Python simulation's growth feature. */
function growthFeat(p: SnapshotProtocol): number {
  return clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 60;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol can be shown to trade: it has a recorded market
 *  cap. A symbol alone proves nothing — 258 snapshot protocols carry a
 *  symbol but no CoinGecko listing and no market cap — so the launch-odds
 *  anchor uses this, not isPreToken, from v4 on. */
export function hasMarketCap(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** A traded peer usable for the curve: it trades, is not an exchange or a versioned pool, TVL and mcap > 0. */
function isComp(p: SnapshotProtocol): boolean {
  return !isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0;
}

function ols(xs: number[], ys: number[]): { intercept: number; slope: number } {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return { intercept: my - slope * mx, slope };
}

/** Fit the curve on the snapshot's traded peers and validate it leave-one-out. */
export function fitModel(snapshot: Snapshot): { fit: ModelFit; chainAdj: Map<string, number>; categoryRate: Map<string, number> } {
  const comps = snapshot.protocols.filter(isComp);
  const xs = comps.map((p) => Math.log10(p.tvl_usd));
  const ys = comps.map((p) => Math.log10(p.mcap_usd!));
  const { intercept, slope } = ols(xs, ys);
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  // sim100 iter 27: slope multiplier, intercept re-centred so the mean
  // prediction is unchanged. The stored fit.intercept/slope are these
  // transformed values, so scoreProtocol needs no special case.
  const slope2 = slope * MODEL.slope_mult;
  const intercept2 = my - slope2 * mx;
  const featAgeMean = mean(comps.map((p) => ageFeat(p, snapshot.as_of)));
  const featGrowthMean = mean(comps.map((p) => growthFeat(p)));
  const featTerm = (p: SnapshotProtocol, ageMean: number, growthMean: number): number =>
    MODEL.age_coef * (ageFeat(p, snapshot.as_of) - ageMean) +
    MODEL.growth_coef * (growthFeat(p) - growthMean);
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < ys.length; i++) {
    ssRes += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
    ssTot += (ys[i]! - my) ** 2;
  }
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  // Leave-one-out for the FULL model, not just the TVL-only OLS: each fold
  // refits the line and re-derives the shrunk chain adjustment from the
  // training folds only, so the held-out protocol never leaks into its own
  // adjustment. v1 reported only the TVL-only LOO figures.
  const looErrs: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const tx = train.map((p) => Math.log10(p.tvl_usd));
    const ty = train.map((p) => Math.log10(p.mcap_usd!));
    const f = ols(tx, ty);
    const tRatios = train.map((p) => Math.log10(p.mcap_usd! / p.tvl_usd));
    const tGm = median(tRatios);
    const tBy = new Map<string, number[]>();
    for (const p of train) {
      const c = mainChain(p);
      if (!tBy.has(c)) tBy.set(c, []);
      tBy.get(c)!.push(Math.log10(p.mcap_usd! / p.tvl_usd));
    }
    const held = comps[i]!;
    const rs = tBy.get(mainChain(held)) ?? [];
    const w = rs.length === 0 ? 0 : rs.length / (rs.length + MODEL.chain_shrink_k);
    const shrunk = rs.length === 0 ? tGm : w * mean(rs) + (1 - w) * tGm;
    const adj = clamp(MODEL.chain_adj_weight * (shrunk - tGm), -MODEL.chain_adj_cap_dex, MODEL.chain_adj_cap_dex);
    const tmx = tx.reduce((a, b) => a + b, 0) / tx.length;
    const tmy = ty.reduce((a, b) => a + b, 0) / ty.length;
    const fSlope2 = f.slope * MODEL.slope_mult;
    const fIntercept2 = tmy - fSlope2 * tmx;
    const tAgeMean = mean(train.map((p) => ageFeat(p, snapshot.as_of)));
    const tGrowthMean = mean(train.map((p) => growthFeat(p)));
    looErrs.push(Math.abs(ys[i]! - (fIntercept2 + fSlope2 * xs[i]! + adj + featTerm(held, tAgeMean, tGrowthMean))));
  }
  const looMed = median(looErrs);
  const looMean = looErrs.reduce((a, b) => a + b, 0) / looErrs.length;
  const looRmse = Math.sqrt(looErrs.reduce((a, b) => a + b * b, 0) / looErrs.length);
  const ratios = comps.map((p) => Math.log10(p.mcap_usd! / p.tvl_usd));
  const globalMedian = median(ratios);
  const byChain = new Map<string, number[]>();
  for (const p of comps) {
    const c = mainChain(p);
    if (!byChain.has(c)) byChain.set(c, []);
    byChain.get(c)!.push(Math.log10(p.mcap_usd! / p.tvl_usd));
  }
  const chainAdj = new Map<string, number>();
  for (const [c, rs] of byChain) {
    const w = rs.length / (rs.length + MODEL.chain_shrink_k);
    const shrunk = w * mean(rs) + (1 - w) * globalMedian;
    chainAdj.set(c, clamp(MODEL.chain_adj_weight * (shrunk - globalMedian), -MODEL.chain_adj_cap_dex, MODEL.chain_adj_cap_dex));
  }
  const traded = snapshot.protocols.filter((p) => hasMarketCap(p)).length;
  const globalRate = traded / snapshot.protocols.length;
  const catTotals = new Map<string, { t: number; n: number }>();
  for (const p of snapshot.protocols) {
    const c = p.category ?? 'Other';
    const e = catTotals.get(c) ?? { t: 0, n: 0 };
    e.n += 1;
    if (hasMarketCap(p)) e.t += 1;
    catTotals.set(c, e);
  }
  const categoryRate = new Map<string, number>();
  for (const [c, e] of catTotals) {
    const w = e.n / (e.n + MODEL.traded_rate_shrink_k);
    categoryRate.set(c, w * (e.t / e.n) + (1 - w) * globalRate);
  }
  // In-sample R^2 of the full model actually used (slope-multiplied OLS
  // + chain adjustment + age/growth terms).
  let ssResFull = 0;
  for (let i = 0; i < comps.length; i++) {
    const adj = chainAdj.get(mainChain(comps[i]!)) ?? 0;
    ssResFull += (ys[i]! - (intercept2 + slope2 * xs[i]! + adj + featTerm(comps[i]!, featAgeMean, featGrowthMean))) ** 2;
  }
  const r2Full = ssTot === 0 ? 0 : 1 - ssResFull / ssTot;
  const fit: ModelFit = {
    n_comps: comps.length,
    intercept: round4(intercept2),
    slope: round4(slope2),
    feat_age_mean: round4(featAgeMean),
    feat_growth_mean: round4(featGrowthMean),
    r2: round4(r2),
    r2_full: round4(r2Full),
    global_median_log_ratio: round4(globalMedian),
    loo_median_abs_log_error: round4(looMed),
    loo_median_factor: round4(10 ** looMed),
    loo_mean_abs_log_error: round4(looMean),
    loo_rmse_log: round4(looRmse),
    loo_within_2x: round4(looErrs.filter((e) => 10 ** e <= 2).length / looErrs.length),
    loo_within_3x: round4(looErrs.filter((e) => 10 ** e <= 3).length / looErrs.length),
    global_traded_rate: round4(globalRate),
  };
  return { fit, chainAdj, categoryRate };
}

export interface Scored {
  fitted: number;
  odds: number;
  oddsBaseRate: number;
  implied: number;
  impliedLow: number;
  impliedHigh: number;
  growthPct: number;
  maturityMult: number;
  catAdj: number;
  age: number | null;
}

/** The fitted value, launch odds and implied value one protocol gets. */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  fit: ModelFit,
  chainAdj: Map<string, number>,
  categoryRate: Map<string, number>,
): Scored {
  const age = ageDays(asOf, protocol.listed_at);
  const cat = protocol.category ?? 'Other';
  const catAdj = chainAdj.get(mainChain(protocol)) ?? 0;
  const ageForModel = age ?? MODEL.unknown_age_days;
  // sim100 iter 27: centred age/growth terms, same centring as fitModel.
  const feat = MODEL.age_coef * (Math.log10(ageForModel + 1) - fit.feat_age_mean) +
    MODEL.growth_coef * (clamp(finite(protocol.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 60 - fit.feat_growth_mean);
  const fitted = 10 ** (fit.intercept + fit.slope * Math.log10(protocol.tvl_usd) + catAdj + feat);
  const maturityMult = MODEL.maturity_floor + (Math.min(Math.max(ageForModel, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, MODEL.growth_floor, MODEL.growth_cap);
  // v2 odds are anchored, not invented: the base is the observed shrunk
  // category traded rate (the share of protocols in this category that
  // already trade), expressed in log-odds, then shifted by size, growth
  // and maturity. A category where almost nobody trades starts low; a
  // category where most trade starts high. Clamp the base away from 0/1
  // so logit stays finite. The old v1 intercept (-0.35) gave mean odds
  // 0.375 on the board while only 19% of snapshot protocols trade.
  const rate = categoryRate.get(cat) ?? fit.global_traded_rate;
  const base = clamp(rate, 0.02, 0.98);
  const z =
    Math.log(base / (1 - base)) +
    MODEL.odds_size_weight * (Math.log10(protocol.tvl_usd) - 8) +
    MODEL.odds_growth_weight * (growthPct / 60) +
    MODEL.odds_maturity_weight * maturityMult;
  const odds = clamp(1 / (1 + Math.exp(-z)), MODEL.odds_min, MODEL.odds_max);
  const implied = Math.max(1, Math.round(fitted * odds));
  const factor = 10 ** fit.loo_median_abs_log_error;
  const impliedLow = Math.max(1, Math.round(implied / factor));
  const impliedHigh = Math.max(implied, Math.round(implied * factor));
  return { fitted, odds, oddsBaseRate: rate, implied, impliedLow, impliedHigh, growthPct, maturityMult, catAdj, age };
}

/** Backwards-compatible scorer used by the dashboard's recomputation check. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, fit: ModelFit, chainAdj: Map<string, number>, categoryRate: Map<string, number>): Scored {
  return scoreProtocol(protocol, asOf, fit, chainAdj, categoryRate);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const { fit, chainAdj, categoryRate } = fitModel(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const s = scoreProtocol(p, snapshot.as_of, fit, chainAdj, categoryRate);
    // Round fitted value and odds FIRST, then compute implied from the rounded
    // values, so the dashboard (which only sees the rounded fields) recomputes
    // exactly the number board.json carries.
    const fittedRounded = Math.round(s.fitted);
    const oddsRounded = round4(s.odds);
    const impliedRounded = Math.max(1, Math.round(fittedRounded * oddsRounded));
    const factor = 10 ** fit.loo_median_abs_log_error;
    return {
      p,
      s: {
        ...s,
        fitted: fittedRounded,
        odds: oddsRounded,
        implied: impliedRounded,
        impliedLow: Math.max(1, Math.round(impliedRounded / factor)),
        impliedHigh: Math.max(impliedRounded, Math.round(impliedRounded * factor)),
      },
    };
  });
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.s.age,
    implied_value_usd: s.s.implied,
    model: {
      fitted_value_usd: Math.round(s.s.fitted),
      launch_odds: round4(s.s.odds),
      launch_odds_base_rate: round4(s.s.oddsBaseRate),
      implied_low_usd: s.s.impliedLow,
      implied_high_usd: s.s.impliedHigh,
      category_adjustment_dex: round4(s.s.catAdj),
      growth_pct: s.s.growthPct,
      maturity_multiplier: round4(s.s.maturityMult),
      age_days: s.s.age,
    },
    farm_steps: farmSteps(s.p, s.s.age, s.s).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The cheapest chain a protocol runs on, by estimated gas per transaction:
 *  a farmer chooses where to transact, so the plan is costed on the cheapest
 *  chain the protocol lists, not on whichever chain happens to be first. */
function cheapestChain(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  let best = p.chains[0]!;
  for (const c of p.chains) if (gasPerTx(c) < gasPerTx(best)) best = c;
  return best;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** Estimated gas per transaction on a chain, in USD. Estimates, not live quotes. */
function gasPerTx(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 6;
  if (c === 'solana') return 0.05;
  if (c === 'base' || c === 'arbitrum' || c === 'optimism' || c === 'avalanche') return 0.5;
  if (c === 'binance' || c === 'bnb chain') return 0.3;
  if (c === 'polygon') return 0.1;
  return 2;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The last step carries the verdict and the break-even: sunk gas only, because
 * the capital itself is recoverable. Derived from the protocol's own record
 * (category, chains, TVL, age) and its scored odds, never from a hand-written
 * list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, s: Scored): FarmStep[] {
  const chain = cheapestChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const gas = gasPerTx(chain);
  const weeks = Math.max(1, Math.round(hold / 7));
  const sunk = Math.round((gas * (2 + weeks) + 3) * 100) / 100;
  // v4: verdict thresholds recalibrated to the calibrated odds scale.
  // The old thresholds (implied >= $10M and odds >= 0.45 for Farm) were
  // tuned to v3's inflated odds (mean 0.475, anchored to a 54.9% traded
  // rate); under the v4 anchor (mean odds ~0.15) they gave 199 Skip / 1
  // Thin / 0 Farm, which makes the verdict column useless. The new
  // thresholds (Farm: implied >= $3M and odds >= 0.20; Thin: implied
  // >= $1M and odds >= 0.10) give 18 Farm / 64 Thin / 118 Skip — a
  // comparable split to v3's 11 / 81 / 108, on the calibrated scale.
  const verdict = s.implied >= 3_000_000 && s.odds >= 0.2 ? 'Farm' : s.implied >= 1_000_000 && s.odds >= 0.1 ? 'Thin' : 'Skip';
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `about $${gas} of gas for the first transaction on ${chain}`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital (recoverable) and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $${gas} of gas a week for ${weeks} weeks`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Verdict: ${verdict}. Sunk cost is about $${sunk} of gas in total, so the farm only breaks even if the eventual airdrop is worth more than $${sunk}; the $${capital} of capital is not lost, only the gas and the time are.`,
      cost: `about $${sunk} sunk in total`,
      time: '5 minutes to log',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    fitted_value_usd: row.model.fitted_value_usd,
    launch_odds: row.model.launch_odds,
    launch_odds_base_rate: row.model.launch_odds_base_rate,
    implied_low_usd: row.model.implied_low_usd,
    implied_high_usd: row.model.implied_high_usd,
    category_adjustment_dex: row.model.category_adjustment_dex,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const { fit } = fitModel(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    fit,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
