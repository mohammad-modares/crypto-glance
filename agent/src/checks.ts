/**
 * Hedera DeFi Agent — unit checks for the pure logic (no network, no key).
 *
 * Covers the Day-1 strategy cases plus the Day-2 SELL work: sized SELL
 * decisions, the fee-reserve floor fix, manual-sell guards, sell min-out
 * math, the exact allowance amount, and the swap deadline.
 *
 * Run: npm run build && npm run agent:checks
 * Exit code 0 = all pass, 1 = any failure.
 */
import { decide, validateManualSell, type StrategyInput } from "./strategy.js";
import {
  amountOutMinBaseUnits,
  amountOutMinTinybars,
  deadlineUnixFrom,
  sauceToBaseUnits,
} from "./saucerswap.js";
import { GUARDS } from "./config.js";

let passed = 0;
let failed = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = Object.is(actual, expected);
  if (ok) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function base(input: Partial<StrategyInput>): StrategyInput {
  return {
    saucePerHbar: 56.8449,
    lastSaucePerHbar: 56.8449,
    avgBuySaucePerHbar: null,
    hbarBalance: 991.56,
    sauceBalance: 0,
    tradesToday: 0,
    ...input,
  };
}

console.log("[checks] strategy — Day-1 cases (unchanged behaviour)");
// 1. First run: no baseline -> HOLD, records baseline.
check("first run HOLDs", decide(base({ lastSaucePerHbar: null })).decision, "HOLD");
// 2. -5% dip -> BUY 10 HBAR.
const dip = decide(base({ lastSaucePerHbar: 60, saucePerHbar: 57 }));
check("dip -> BUY", dip.decision, "BUY");
check("dip BUY size is 10 HBAR", dip.amountHbar, GUARDS.tradeSizeHbar);
check("dip BUY sells 0 SAUCE", dip.amountSauce, 0);
// 3. No dip -> HOLD.
check("no dip HOLDs", decide(base({})).decision, "HOLD");
// 5. Daily limit -> HOLD even on a dip.
check(
  "daily limit HOLDs",
  decide(base({ lastSaucePerHbar: 60, saucePerHbar: 57, tradesToday: 2 })).decision,
  "HOLD",
);
// 6. Below floor (25 < 20 + 10) + dip -> HOLD.
check(
  "below floor HOLDs a BUY",
  decide(base({ lastSaucePerHbar: 60, saucePerHbar: 57, hbarBalance: 25 })).decision,
  "HOLD",
);

console.log("[checks] strategy — SELL sizing + fee-reserve floor (Day-2 fix)");
// 4. +6% vs avg buy -> SELL, sized to the FULL SAUCE balance.
const sell = decide(
  base({
    avgBuySaucePerHbar: 56.8449,
    saucePerHbar: 56.8449 * 1.06,
    sauceBalance: 284.224551,
  }),
);
check("+6% vs avg buy -> SELL", sell.decision, "SELL");
check("SELL size is the full SAUCE balance", sell.amountSauce, 284.224551);
check("SELL spends 0 HBAR", sell.amountHbar, 0);
// 7. SELL signal with HBAR 25 (>= floor 20, < floor + trade size 30) FIRES.
//    Day-1 code checked floor + trade size before the SELL branch, so this
//    signal could never fire; a SELL adds HBAR, it only needs the fee reserve.
check(
  "SELL fires with HBAR above the fee floor",
  decide(
    base({
      avgBuySaucePerHbar: 56.8449,
      saucePerHbar: 56.8449 * 1.06,
      sauceBalance: 284.224551,
      hbarBalance: 25,
    }),
  ).decision,
  "SELL",
);
// 8. SELL signal with HBAR below the fee floor -> HOLD.
check(
  "SELL blocked below the fee floor",
  decide(
    base({
      avgBuySaucePerHbar: 56.8449,
      saucePerHbar: 56.8449 * 1.06,
      sauceBalance: 284.224551,
      hbarBalance: 10,
    }),
  ).decision,
  "HOLD",
);
// 9. Take-profit price but no SAUCE held -> HOLD.
check(
  "no SAUCE held HOLDs",
  decide(base({ avgBuySaucePerHbar: 56.8449, saucePerHbar: 56.8449 * 1.06 })).decision,
  "HOLD",
);

console.log("[checks] manual-sell guards (validateManualSell)");
const sellOk = {
  sauceIn: 50,
  sauceBalance: 284.224551,
  hbarOut: 0.88,
  hbarBalance: 991.56,
  tradesToday: 0,
};
check("valid sell passes", validateManualSell(sellOk), null);
check(
  "sell more than held refused",
  validateManualSell({ ...sellOk, sauceIn: 300 }) !== null,
  true,
);
check(
  "sell with HBAR out over the 10 HBAR cap refused",
  validateManualSell({ ...sellOk, hbarOut: 11 }) !== null,
  true,
);
check(
  "sell below the fee floor refused",
  validateManualSell({ ...sellOk, hbarBalance: 10 }) !== null,
  true,
);
check(
  "sell at the daily limit refused",
  validateManualSell({ ...sellOk, tradesToday: 2 }) !== null,
  true,
);
check(
  "sell of 0 SAUCE refused",
  validateManualSell({ ...sellOk, sauceIn: 0 }) !== null,
  true,
);
check(
  "sell of NaN refused",
  validateManualSell({ ...sellOk, sauceIn: Number.NaN }) !== null,
  true,
);

console.log("[checks] sell math (min-out, allowance amount, deadline)");
// Day-1 quote: 5 HBAR -> 284.224551 SAUCE; min-out at 1% slippage.
check(
  "BUY min-out 1% on 284.224551 SAUCE",
  amountOutMinBaseUnits(284.224551),
  281382305,
);
check("BUY min-out 0% slippage", amountOutMinBaseUnits(284.224551, 0), 284224551);
// SELL min-out: 0.88 HBAR out at 1% -> 87,120,000 tinybars.
check("SELL min-out 1% on 0.88 HBAR", amountOutMinTinybars(0.88), 87120000);
check("SELL min-out 0% slippage", amountOutMinTinybars(0.88, 0), 88000000);
// Allowance amount: the router is approved for EXACTLY the SAUCE being
// sold, never an unlimited allowance.
check("allowance for a 50 SAUCE sell", sauceToBaseUnits(50), 50000000);
check("allowance for the full balance", sauceToBaseUnits(284.224551), 284224551);
// Deadline: 5 minutes (300 s) from now.
check("deadline is now + 300 s", deadlineUnixFrom(1796322561000), 1796322861);
check("deadline honours a custom window", deadlineUnixFrom(1000000000000, 60), 1000000060);

console.log(`[checks] ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
