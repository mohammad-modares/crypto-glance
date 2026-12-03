# Hedera DeFi Agent — Crypto Glance (ETHGlobal Agentic Markets, Dec 2026)

Rule-based agent that watches the SaucerSwap V1 HBAR/SAUCE pool on Hedera
testnet and executes swaps on its own rules. Built during the event
(3–6 Dec 2026) as the new feature of the pre-existing Crypto Glance app.

## What it does

1. **Quote** — live `getAmountsOut` from the V1 router. Read-only, but it
   needs the key in `.env`: the SDK requires an operator even for this
   call (the small query fee is paid from the operator account).
2. **Decide** — BUY on a >=3% dip vs the last recorded price, SELL on
   >=5% above the average buy price, otherwise HOLD (see `src/strategy.ts`).
3. **Execute** — a real `swapExactETHForTokens` (BUY) or
   `swapExactTokensForETH` (SELL, after an exact-amount token allowance)
   signed by the operator account (testnet only), receipt checked for
   `SUCCESS`. A SELL always sells the full SAUCE balance; the SELL
   min-out comes from a SAUCE→HBAR quote at the sell size, never from
   the inverted BUY quote.
4. **Log** — every run appends to `ledger.json` (committed): inputs,
   decision, reason, tx ID + HashScan link. The ledger is the audit trail.

## Guards (hard-coded)

- Max 10 HBAR per trade; 20 HBAR floor (fee reserve); max 2 trades/day
- 1% slippage; 5-minute swap deadline
- `DRY_RUN=true` by default: logs the would-be swap, sends nothing

## Setup (builder's machine only)

```bash
cd agent
npm install
cp .env.example .env
# Edit .env: paste the TESTNET operator key (never mainnet, never commit).
# The key stays on your machine; .env is gitignored.
npm run build
```

## Commands

```bash
npm run agent:quote      # quote: 5 HBAR -> SAUCE (needs key in .env — the SDK pays the small query fee from the operator account)
npm run agent:preflight  # associate SAUCE + USDC on the operator (needs key)
npm run agent:once       # one decision cycle (quote, decide, maybe swap)
npm run agent:swap       # explicit manual swap (Day-1 first swap: --amount 5)
npm run agent:swap -- --side sell --amount-sauce 50 --reason sell-test  # manual SELL (test path)
npm run agent:watch      # `once` now, then hourly
npm run agent:checks     # unit checks: strategy + sell guards + sell math (no network, no key)
```

The Day-1 first swap (documented, manual trigger, labelled in the ledger):

```bash
DRY_RUN=false npm run agent:swap -- --amount 5 --reason manual-first-swap
```

Executed 3 Dec 2026 ~22:00 Tehran: 5 HBAR → 284.224551 SAUCE,
tx `0.0.11607222@1796322561.846263613` (SUCCESS),
https://hashscan.io/testnet/transaction/0.0.11607222@1796322561.846263613.
The SELL path (rule-based + manual `--side sell`) was built and unit-checked
on Day 2 (`npm run agent:checks`, 28 checks) and is still awaiting its
first live run on the builder's laptop — the test sell is 50 SAUCE
(`--side sell --amount-sauce 50 --reason sell-test`).

## Verified constants (3 Dec 2026, mirror node)

| Item | Value |
|---|---|
| Operator | 0.0.11607222 (1,000 HBAR; EVM 0x4ca166fa7c294652351e16585f4c44f0ea56d4c3) |
| Router (V1) | 0.0.19264 |
| WHBAR | 0.0.15058 (0.0.15057 does NOT exist on testnet) |
| SAUCE | 0.0.1183558 |
| USDC | 0.0.429274 (token exists; NO WHBAR/USDC pool — SAUCE pair only) |
| Quote (5 HBAR) | ~284 SAUCE |

Quote via the SDK `ContractCallQuery` (consensus node) — mirror-node REST
contract calls and the HashIO relay proved unreliable from the build machine.
NOTE: the SDK requires an operator (key in `.env`) even for the read-only
quote — the small query fee is paid from the operator account.
The swap `to` address is the operator's real `evm_address` from the mirror
node (resolved at runtime), never computed from the account ID.

## Files

| File | Purpose |
|---|---|
| `src/agent.ts` | Run loop + CLI (quote/preflight/once/swap/watch) |
| `src/strategy.ts` | Pure BUY/SELL/HOLD rules + guards + manual-sell validation |
| `src/saucerswap.ts` | Router quote + swap calls (HBAR<->SAUCE), min-out + deadline math |
| `src/checks.ts` | Unit checks for strategy + sell guards + sell math (no network) |
| `src/mirror.ts` | Mirror-node REST reads (balances, tx history) |
| `src/ledger.ts` | Append-only `ledger.json` writer + stats |
| `src/preflight.ts` | Token association (SAUCE + USDC) |
| `src/config.ts` | IDs, guards, minimal .env loader |
| `ledger.json` | Committed audit trail (decisions + tx links) |
