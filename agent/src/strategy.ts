/**
 * Hedera DeFi Agent — decision rules (pure, testable, no I/O).
 *
 * Strategy: "dip-buy + take-profit rotation", HBAR <-> SAUCE only.
 *  - BUY: SAUCE >=3% below the last recorded price AND enough free HBAR.
 *  - SELL: SAUCE >=5% above the agent's average buy price AND SAUCE held.
 *    A SELL sells the FULL SAUCE balance (sized by the decision, see
 *    `amountSauce`) — there is no partial take-profit in this strategy.
 *  - Otherwise HOLD, with the reason logged.
 *
 * Guards (hard-coded): max 10 HBAR/trade, 20 HBAR floor, max 2
 * trades/day, 1% slippage (applied by the caller), 5-min deadline.
 * The floor means different things per side: a BUY must leave
 * floor + trade size in HBAR (it spends HBAR); a SELL only needs the
 * floor itself as a fee reserve (it ADDS HBAR). The first run has no
 * baseline price, so it records the baseline and HOLDs — the Day-1
 * first swap is an explicit manual trigger instead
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
  /** SAUCE to sell on a SELL (0 for BUY/HOLD). Always the full balance. */
  amountSauce: number;
}

export function decide(input: StrategyInput): StrategyDecision {
  const { saucePerHbar, lastSaucePerHbar, avgBuySaucePerHbar } = input;

  if (input.tradesToday >= GUARDS.maxTradesPerDay) {
    return {
      decision: "HOLD",
      reason: `daily trade limit reached (${input.tradesToday}/${GUARDS.maxTradesPerDay})`,
      amountHbar: 0,
      amountSauce: 0,
    };
  }

  // SELL first: a take-profit signal beats a dip-buy on the same run.
  // A SELL adds HBAR, so it only needs the floor as a fee reserve —
  // unlike a BUY it must NOT be blocked by the floor + trade-size check
  // (Day-1 code checked the floor before the SELL branch, so a SELL
  // signal with 20–30 HBAR could never fire).
  if (
    avgBuySaucePerHbar !== null &&
    input.sauceBalance > 0 &&
    saucePerHbar >= avgBuySaucePerHbar * (1 + GUARDS.sellGainPct / 100)
  ) {
    if (input.hbarBalance < GUARDS.minHbarFloor) {
      return {
        decision: "HOLD",
        reason:
          `take-profit signal, but HBAR balance ${input.hbarBalance} is below ` +
          `the fee-reserve floor ${GUARDS.minHbarFloor} — keeping the reserve`,
        amountHbar: 0,
        amountSauce: 0,
      };
    }
    return {
      decision: "SELL",
      reason:
        `SAUCE ${saucePerHbar.toFixed(2)}/HBAR is ` +
        `${(((saucePerHbar / avgBuySaucePerHbar - 1) * 100)).toFixed(1)}% above ` +
        `avg buy ${avgBuySaucePerHbar.toFixed(2)}/HBAR (>= +${GUARDS.sellGainPct}%) — ` +
        `selling all ${input.sauceBalance.toFixed(2)} SAUCE`,
      amountHbar: 0,
      amountSauce: input.sauceBalance,
    };
  }

  // BUY side: must leave floor + trade size in HBAR after spending.
  if (input.hbarBalance < GUARDS.minHbarFloor + GUARDS.tradeSizeHbar) {
    return {
      decision: "HOLD",
      reason:
        `HBAR balance ${input.hbarBalance} below floor ${GUARDS.minHbarFloor} + ` +
        `trade size ${GUARDS.tradeSizeHbar} — keeping the fee reserve`,
      amountHbar: 0,
      amountSauce: 0,
    };
  }

  if (lastSaucePerHbar === null) {
    return {
      decision: "HOLD",
      reason: `no baseline price yet — recording ${saucePerHbar.toFixed(2)} SAUCE/HBAR as baseline`,
      amountHbar: 0,
      amountSauce: 0,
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
      amountSauce: 0,
    };
  }

  return {
    decision: "HOLD",
    reason:
      `SAUCE ${saucePerHbar.toFixed(2)}/HBAR vs last ` +
      `${lastSaucePerHbar.toFixed(2)}/HBAR — no dip (>= -${GUARDS.buyDipPct}%) ` +
      `and no take-profit signal`,
    amountHbar: 0,
    amountSauce: 0,
  };
}

/** Inputs for a manual (explicit-trigger) SAUCE -> HBAR sell. */
export interface ManualSellInput {
  /** SAUCE to sell (whole units, e.g. 50). */
  sauceIn: number;
  /** SAUCE currently held. */
  sauceBalance: number;
  /** HBAR the live quote says `sauceIn` buys (before slippage). */
  hbarOut: number;
  /** HBAR currently held (fee reserve). */
  hbarBalance: number;
  /** Executed (non-dry-run) trades already made today (UTC). */
  tradesToday: number;
}

/**
 * Guard check for a manual sell. Returns an error string when the sell
 * must be refused, else null. Same guards as a BUY, mapped to the sell
 * side: the quoted HBAR out must fit the max-per-trade cap, the HBAR
 * balance must keep the fee-reserve floor (a sell adds HBAR, so no
 * floor + trade-size check), max 2 trades/day.
 */
export function validateManualSell(input: ManualSellInput): string | null {
  if (!Number.isFinite(input.sauceIn) || input.sauceIn <= 0) {
    return "--amount-sauce must be a number > 0";
  }
  if (input.sauceIn > input.sauceBalance) {
    return (
      `--amount-sauce ${input.sauceIn} exceeds SAUCE balance ` +
      `${input.sauceBalance.toFixed(6)}`
    );
  }
  if (!Number.isFinite(input.hbarOut) || input.hbarOut <= 0) {
    return `live quote returned no HBAR out for ${input.sauceIn} SAUCE`;
  }
  if (input.hbarOut > GUARDS.maxHbarPerTrade) {
    return (
      `quoted ${input.hbarOut.toFixed(4)} HBAR out exceeds max ` +
      `${GUARDS.maxHbarPerTrade} HBAR per trade`
    );
  }
  if (input.hbarBalance < GUARDS.minHbarFloor) {
    return (
      `HBAR balance ${input.hbarBalance} below fee-reserve floor ` +
      `${GUARDS.minHbarFloor}`
    );
  }
  if (input.tradesToday >= GUARDS.maxTradesPerDay) {
    return `daily trade limit reached (${input.tradesToday}/${GUARDS.maxTradesPerDay})`;
  }
  return null;
}
