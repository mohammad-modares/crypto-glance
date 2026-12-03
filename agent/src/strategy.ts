/**
 * Hedera DeFi Agent — decision rules (pure, testable, no I/O).
 *
 * Strategy: "dip-buy + take-profit rotation", HBAR <-> SAUCE only.
 *  - BUY: SAUCE >=3% below the last recorded price AND enough free HBAR.
 *  - SELL: SAUCE >=5% above the agent's average buy price AND SAUCE held.
 *  - Otherwise HOLD, with the reason logged.
 *
 * Guards (hard-coded): max 10 HBAR/trade, 20 HBAR floor, max 2
 * trades/day, 1% slippage (applied by the caller), 5-min deadline.
 * The first run has no baseline price, so it records the baseline and
 * HOLDs — the Day-1 first swap is an explicit manual trigger instead
 * (`agent:swap --amount 5`), labelled as such in the ledger.
 */
import { GUARDS } from "./config.js";

export type Decision = "BUY" | "SELL" | "HOLD";

export interface StrategyInput {
  /** Live quote: SAUCE per 1 HBAR. */
  saucePerHbar: number;
  /** Last recorded quote, or null on the first run. */
  lastSaucePerHbar: number | null;
  /** Volume-weighted average buy price, or null if never bought. */
  avgBuySaucePerHbar: number | null;
  hbarBalance: number;
  sauceBalance: number;
  /** Executed (non-dry-run) trades already made today (UTC). */
  tradesToday: number;
}

export interface StrategyDecision {
  decision: Decision;
  reason: string;
  /** HBAR to spend on a BUY (0 for SELL/HOLD). */
  amountHbar: number;
}

export function decide(input: StrategyInput): StrategyDecision {
  const { saucePerHbar, lastSaucePerHbar, avgBuySaucePerHbar } = input;

  if (input.tradesToday >= GUARDS.maxTradesPerDay) {
    return {
      decision: "HOLD",
      reason: `daily trade limit reached (${input.tradesToday}/${GUARDS.maxTradesPerDay})`,
      amountHbar: 0,
    };
  }
  if (input.hbarBalance < GUARDS.minHbarFloor + GUARDS.tradeSizeHbar) {
    return {
      decision: "HOLD",
      reason:
        `HBAR balance ${input.hbarBalance} below floor ${GUARDS.minHbarFloor} + ` +
        `trade size ${GUARDS.tradeSizeHbar} — keeping the fee reserve`,
      amountHbar: 0,
    };
  }

  // SELL first: a take-profit signal beats a dip-buy on the same run.
  if (
    avgBuySaucePerHbar !== null &&
    input.sauceBalance > 0 &&
    saucePerHbar >= avgBuySaucePerHbar * (1 + GUARDS.sellGainPct / 100)
  ) {
    return {
      decision: "SELL",
      reason:
        `SAUCE ${saucePerHbar.toFixed(2)}/HBAR is ` +
        `${(((saucePerHbar / avgBuySaucePerHbar - 1) * 100)).toFixed(1)}% above ` +
        `avg buy ${avgBuySaucePerHbar.toFixed(2)}/HBAR (>= +${GUARDS.sellGainPct}%) — ` +
        `selling all ${input.sauceBalance.toFixed(2)} SAUCE`,
      amountHbar: 0,
    };
  }

  if (lastSaucePerHbar === null) {
    return {
      decision: "HOLD",
      reason: `no baseline price yet — recording ${saucePerHbar.toFixed(2)} SAUCE/HBAR as baseline`,
      amountHbar: 0,
    };
  }
  if (saucePerHbar <= lastSaucePerHbar * (1 - GUARDS.buyDipPct / 100)) {
    return {
      decision: "BUY",
      reason:
        `SAUCE ${saucePerHbar.toFixed(2)}/HBAR is ` +
        `${(((1 - saucePerHbar / lastSaucePerHbar) * 100)).toFixed(1)}% below ` +
        `last price ${lastSaucePerHbar.toFixed(2)}/HBAR (>= -${GUARDS.buyDipPct}%)`,
      amountHbar: GUARDS.tradeSizeHbar,
    };
  }

  return {
    decision: "HOLD",
    reason:
      `SAUCE ${saucePerHbar.toFixed(2)}/HBAR vs last ` +
      `${lastSaucePerHbar.toFixed(2)}/HBAR — no dip (>= -${GUARDS.buyDipPct}%) ` +
      `and no take-profit signal`,
    amountHbar: 0,
  };
}
