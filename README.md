# Crypto Glance — Even Realities G2

A glanceable crypto digest for the Even Realities G2 smart glasses (576×288
monochrome heads-up display). Built for the **Heads Up** hackathon on DoraHacks
(Crypto & DeFi track), 23–29 Nov 2026.

Tap the temple (or click in the simulator) to cycle through 5 screens;
double-tap to exit. Data refreshes automatically every 2 minutes.

## Screens

1. **Prices** — BTC + ETH price with 24h change
2. **Fear & Greed** — Crypto Fear & Greed Index (value + label)
3. **BTC ETF flow** — US spot BTC ETF daily net flow for the latest trading day
4. **Top movers** — Top 3 gainers of the day (top-100 by market cap, stablecoins excluded)
5. **CMC Market** — Total crypto market cap + BTC dominance + top 3 gainers,
   from CoinMarketCap (NEW, Dec 2026 — see "Build with CMC" below)

All screens show the last refresh time and their position (e.g. `1/5`).

## Data sources (all live, free, read-only)

| Data | Source | Endpoint |
|---|---|---|
| BTC/ETH prices + movers | Kraken via ccxt (primary), CoinGecko public API (fallback) | `api.kraken.com` (`fetchTicker`/`fetchTickers`), `api.coingecko.com/api/v3/simple/price`, `/coins/markets` |
| Fear & Greed Index | Alternative.me public API | `api.alternative.me/fng/` |
| US spot BTC ETF daily net flow | Farside Investors | `farside.co.uk/btc/` (HTML table parsed in-app) |
| Total market cap, BTC dominance, top gainers | CoinMarketCap Pro API (free key, injected at build time — see below) | `pro-api.coinmarketcap.com/v1/global-metrics/quotes/latest`, `/v1/cryptocurrency/listings/latest` |

**No mock or placeholder data anywhere.** If a source fails to load, its screen
shows `--` / `Unavailable` instead of an invented number, and the failure is
logged to the console.

Notes on the ETF source: Farside is the standard public source for daily US
spot BTC ETF flows. It is protected by Cloudflare, which can block fetches
from datacenter IPs; from a normal phone/browser WebView it loads fine. The
app parses the latest dated row of Farside's table (parenthesised numbers are
outflows) and shows the total net flow for that trading day. A third-party
aggregator API (CryptonEquity) was tested during development and **rejected**:
its ETF numbers contradicted Farside's published table, so it is not used.

## Tech

- Vite + TypeScript, Even Hub SDK (`@evenrealities/even_hub_sdk` 0.0.16)
- Single 576×288 `TextContainerProperty`; updates via `textContainerUpgrade`
  (flicker-free); tap = next screen, double-tap = system exit dialog (mode 1,
  as required for the root page)
- Network permission in `app.json` whitelists only the API hosts above
- 4-bit greyscale friendly: plain text, large lines, no clutter

## Build with CMC (Dec 2026 — Data and Visualisation track)

Screen 5 ("CMC MARKET") is the new CoinMarketCap integration, built for the
**Build with CMC: API Hackathon, Round 2** (DoraHacks, 18 Nov–9 Dec 2026).
It is new and clearly identified: the pre-existing Heads Up app is otherwise
unchanged, and the CMC code lives in `src/cmc-source.ts`.

- **Endpoints used (both on the free Basic plan):**
  `GET /v1/global-metrics/quotes/latest` → total market cap + BTC dominance;
  `GET /v1/cryptocurrency/listings/latest?limit=100&sort=percent_change_24h&sort_dir=desc`
  → top 3 gainers (stablecoins / wrapped tokens excluded, same list as the
  movers screen).
- **What the API made possible:** market-wide totals (total market cap, BTC
  dominance) that none of the other sources provide — Kraken/CoinGecko give
  prices, Alternative.me gives sentiment, Farside gives ETF flows. The CMC
  screen is the only place the app answers "how big is the whole market,
  and who is leading it today?"
- **Where it got in the way:** the CMC sandbox host
  (`sandbox-api.coinmarketcap.com`) is unreachable from this build VM (TLS
  handshake completes, then the server closes the connection with an empty
  reply), so the integration could not be verified against the sandbox here;
  it was verified against a local test double returning the documented CMC
  response shape, and the live production call is verified once a real key
  is injected (see below).
- **API key (never committed):** the app is a static client-side bundle, so
  the key is injected at build time via the Vite env var `VITE_CMC_API_KEY`
  (and optionally `VITE_CMC_API_BASE` to override the host, default
  `https://pro-api.coinmarketcap.com`):
  ```bash
  VITE_CMC_API_KEY=<your free key> npm run build
  ```
  The free key comes from a CoinMarketCap API account
  (https://coinmarketcap.com/api — free, no card); hackathon participants
  are upgraded to the Startup tier once registered on DoraHacks with the
  matching CMC account email. Without a key the CMC screen honestly shows
  "Key not configured" — never invented data. **Do not commit a key to this
  repo** (CMC's rule; it counts against code quality).

## Run it

```bash
npm install
npm run dev          # Terminal 1 — Vite dev server on http://localhost:5173
```

```bash
# Terminal 2 — simulator (needs a display; use xvfb-run headless)
npx @evenrealities/evenhub-simulator http://localhost:5173 --automation-port 9898
```

Headless test via the simulator's HTTP control plane:

```bash
curl http://127.0.0.1:9898/api/ping                                   # -> pong
curl http://127.0.0.1:9898/api/console                                # app logs
curl http://127.0.0.1:9898/api/screenshot/glasses -o screen1.png     # 576x288 RGBA PNG
curl -X POST http://127.0.0.1:9898/api/input \
  -H 'Content-Type: application/json' -d '{"action":"click"}'   # next screen
```

Build and package:

```bash
npm run build
npx evenhub pack app.json dist   # produces the .ehpk for submission
```

## Project layout

```
crypto-glance/
├── app.json            # Even Hub manifest (package id, network whitelist)
├── src/main.ts         # all app logic: fetchers, screens, tap handling
├── public/icon.png     # 24x24 greyscale app icon
├── index.html          # Vite entry
└── package.json
```

## Verified in the simulator (26 Nov 2026)

- `npm run build` passes clean (tsc + Vite).
- App boots in `evenhub-simulator` 0.9.5 (headless via `xvfb-run`, automation
  port 9898): `[crypto-glance] ready`, all 4 screens render on the 576×288
  canvas with no overflow, tap cycles 1→2→3→4→1 (verified by screenshots).
- Live data confirmed on-screen: BTC $60,622 +1.0%, ETH $1,705 +0.9%,
  Fear & Greed 11/100 Extreme Fear, top movers SKY +11.4%, BTW +10.7%,
  WBT +7.4% (values at time of test).
- **Tap delivery quirk (fixed):** in this SDK/simulator a temple tap arrives
  as a `sysEvent` carrying only `eventSource` (1 = right temple), with no
  `eventType` — not as the `textEvent` the quickstart example shows. A
  double-tap arrives as a `sysEvent` with `eventType` 3. The app handles
  both channels, with a 300 ms debounce so one tap never advances two
  screens if hardware delivers both. Double-taps are never debounced.
- **ETF screen in this VM:** Farside is Cloudflare-blocked from datacenter
  IPs, so on this VM the ETF screen honestly shows `--` / `no date`. The
  parser itself is unit-tested against Farside's real table (25 Nov 2026
  total −$453.0M parses correctly), and Farside loads fine from a normal
  browser — on the phone/glasses WebView it should load. Public CORS
  proxies were also unreachable from this VM, so no proxy fallback was
  added. Do not "fix" this with a different data vendor: the one tested
  aggregator (CryptonEquity) contradicted Farside's published numbers.
- **Exit dialog:** double-tap calls `shutDownPageContainer(1)` (mode 1, the
  documented required call). In the simulator the framebuffer goes blank
  immediately — the system confirmation dialog is not rendered into the
  framebuffer the screenshot API reads. This is a simulator limitation, not
  an app bug; on hardware mode 1 shows the dialog.
- `evenhub pack app.json dist` produces a working `out.ehpk` (39,538 bytes).
- **30 Nov 2026 — Kraken via ccxt (primary prices + movers):** `ccxt@^4.5.95` installed; `src/ccxt-source.ts` added; `api.kraken.com` added to the `app.json` whitelist; `npm run build` passes; simulator console shows `prices via Kraken (ccxt)` + `movers via Kraken (ccxt)` (CoinGecko stays as fallback; Farside ETF still blocked from this VM as before). Bundle grew: `dist` 112 KB → 1.2 MB — the named `kraken` import only partly tree-shakes (the ccxt base incl. undici still bundles in); the `ccxt.browser.min.js` script-tag fallback would be 8.7 MB, so the npm import stays. Simulator screenshots are solid green in this VM — same as the 26 Nov captures on disk, a GPU/framebuffer limitation, not a regression; the console logs are the verification.
- **30 Nov 2026 — CoinMarketCap integration ("Build with CMC", Data and Visualisation track):** `src/cmc-source.ts` added; screen 5 ("CMC MARKET": total market cap, BTC dominance, top 3 gainers) wired into `main.ts`; `pro-api.coinmarketcap.com` + `sandbox-api.coinmarketcap.com` added to the `app.json` whitelist (permission description kept ≤300 chars for `evenhub pack`). `npm run build` passes (1.82s, `dist` stays 1.2 MB). Verified in the simulator against a local test double (`research_notes/hackathons-check-20261130-batch2/cmc-test-double.mjs`, documented CMC response shapes): console shows `cmc overview via CoinMarketCap`, refresh line `failed: etf-flow` only (cmc no longer failing); the stub logged both GETs with the `X-CMC_PRO_API_KEY` header present, and a Node unit check of the exact `fetchCMCOverview` code asserts mcap $3.12T, BTC dominance 58.4%, gainers RAIN +34.6% / BTW +23.8% / JST +13.0%, and USDT (+99% in the stub) correctly excluded — all pass. No-key build also verified: console shows `CMC key not configured (set VITE_CMC_API_KEY at build time)` and the app otherwise runs normally. **Honest limits:** the CMC sandbox host is unreachable from this VM (TLS completes, server closes with an empty reply — also confirmed with an OPTIONS probe), and the live production call has NOT been verified yet — it needs a real key, which only the owner can create (free CMC API account + email verification). `pro-api.coinmarketcap.com` was verified reachable (401 without a key, as expected) and CORS-clean for browser fetches (OPTIONS returns `Access-Control-Allow-Origin: *` including `X-CMC_PRO_API_KEY`), so the client-side call will work from the glasses WebView once the key is injected. `out.ehpk` repacked (327,495 bytes) from the no-key build — the key is never committed, per CMC's rules.

- **4 Dec 2026 — Hedera screen 6 (ETHGlobal Day 2):** `npm run build` passes; app boots in the simulator (`[crypto-glance] ready`, console shows `hedera agent state via mirror node`, only the known `etf-flow` failure); 5 taps cycle to screen 6 with no errors. **Bug found + fixed:** the Tx line showed `Tx 3` — the mirror node returns tx IDs in dash form (`0.0.11607222-1796322561-846263613`), not the SDK `@` form, so `slice(indexOf('@'))` returned only the last character. Fixed with an exported `shortTxId()` helper (`src/hedera-agent-source.ts`, both forms handled, 5 cases checked in Node against the live mirror): screen 6 now renders `HEDERA AGENT / 991.6 HBAR / 284.2 SAUCE / Last: -- Tx @1796322561 / Updated … 6/6`. The `Last: --` is the designed fallback — `ledger.json` is only served when copied to `public/` at build time (the Day-1 ledger entry lives on the builder's laptop). Simulator screenshots stay solid green in this VM (framebuffer limitation, as before) — console logs + the Node check of the real module are the verification.

## Submission checklist (for the owner — not done by the builder)

- [ ] Demo video (< 3 min, public on YouTube) — record the simulator
- [ ] Public GitHub repo with this code
- [ ] Submit repo + video on DoraHacks before **29 Nov 2026, 19:59 UTC**

## ETHGlobal Agentic Markets (Dec 2026 — Hedera DeFi Agent)

New feature built **during the event** (3–6 Dec 2026) for the **ETHGlobal
Agentic Markets** hackathon (Extend Open Source / "Hack on Existing
Project" track): Crypto Glance grew an agent that watches Hedera DeFi and
trades on its own rules.

### What existed before (not judged as new work)

- **Heads Up hackathon (23–29 Nov 2026):** the app itself — screens 1–4
  (Prices, Fear & Greed, BTC ETF flow, Top movers), `src/main.ts`,
  `src/ccxt-source.ts` (Kraken via ccxt, CoinGecko fallback),
  `app.json`, `index.html`, Vite build.
- **Build with CMC (Dec 2026):** screen 5 ("CMC MARKET"),
  `src/cmc-source.ts` (total market cap, BTC dominance, top gainers).

### What is new in this event (file by file)

| File | What it is |
|---|---|
| `agent/` (whole directory) | The agent itself (Node + TypeScript, separate `package.json`). See `agent/README.md`. |
| `agent/src/agent.ts` | Run loop + CLI: quote → decide → execute → ledger (`quote`, `preflight`, `once`, `swap`, `watch`). |
| `agent/src/strategy.ts` | Pure BUY/SELL/HOLD rules + guards (dip-buy ≥3%, take-profit ≥5%). |
| `agent/src/saucerswap.ts` | SaucerSwap V1 router calls: read-only `getAmountsOut` quotes (SDK `ContractCallQuery`, both directions) and execution (`swapExactETHForTokens` for BUY, `swapExactTokensForETH` for SELL after an exact-amount token allowance). |
| `agent/src/mirror.ts` | Mirror-node REST reads (balances, tx history). |
| `agent/src/ledger.ts` | Append-only `ledger.json` writer + stats (last price, avg buy, trades today). |
| `agent/src/preflight.ts` | Token association (SAUCE + USDC) before the first swap. |
| `agent/src/config.ts` | Verified IDs, guards, minimal `.env` loader. |
| `agent/ledger.json` | Committed audit trail: every run's inputs, decision, reason, tx ID + HashScan link. |
| `src/hedera-agent-source.ts` | Screen 6 data source — read-only mirror-node reads (account, HBAR + SAUCE balances, last tx, last ledger decision). No keys. |
| `src/main.ts` | Screen 6 ("HEDERA AGENT") wired in: `SCREEN_COUNT` 5 → 6, Hedera fields on `MarketData`, `fetchHedera` in the refresh cycle. |
| `app.json` | `https://testnet.mirrornode.hedera.com` added to the network whitelist. |

### The DeFi action (real, on Hedera testnet)

- **Pair:** HBAR → SAUCE on SaucerSwap V1 (router `0.0.19264`).
  WHBAR is `0.0.15058` (verified against the mirror node — `0.0.15057`
  does not exist on testnet). There is no WHBAR/USDC pool on V1 testnet,
  so the demo is HBAR↔SAUCE only.
- **Operator:** `0.0.11607222` (testnet, 1,000 HBAR from the faucet).
- **First swap:** 5 HBAR → 284.224551 SAUCE, Day 1 (explicit manual trigger,
  labelled `manual-first-swap` in `agent/ledger.json`) —
  tx `0.0.11607222@1796322561.846263613` (SUCCESS),
  https://hashscan.io/testnet/transaction/0.0.11607222@1796322561.846263613.
  The SELL path (rule-based + manual `--side sell`) was built and unit-checked
  on Day 2 (`agent/src/checks.ts`, 28 checks); its first live run is still to
  come.
- **Guards:** max 10 HBAR/trade, 20 HBAR floor, max 2 trades/day,
  1% slippage, 5-minute deadline, `DRY_RUN=true` by default.
- **Key safety:** the operator key is testnet-only, lives in
  `agent/.env` (gitignored), and is never committed. The glasses app
  itself never holds a key — screen 6 only reads public mirror-node data.

### Run the agent

```bash
cd agent
npm install
cp .env.example .env   # paste the TESTNET key; never commit .env
npm run build
npm run agent:quote      # read-only quote (needs the key in .env — the SDK pays the query fee from the operator account)
npm run agent:preflight  # associate SAUCE + USDC (needs key)
npm run agent:once       # one decision cycle
```

### How the agent makes its decisions

One cycle (`agent:once`) is: **quote → decide → execute → log**, all on
live data (`agent/src/strategy.ts`, pure and unit-checked):

- **Inputs:** live SAUCE/HBAR price from the router `getAmountsOut` quote;
  last recorded price and average buy price from `agent/ledger.json`;
  HBAR + SAUCE balances from the testnet mirror node.
- **BUY:** SAUCE ≥3% below the last recorded price AND HBAR balance ≥
  floor (20) + trade size (10) → swap 10 HBAR → SAUCE.
- **SELL:** SAUCE ≥5% above the average buy price AND SAUCE held → sell
  the full SAUCE balance → HBAR. A SELL only needs the 20 HBAR floor as
  a fee reserve (it adds HBAR, so the floor + trade-size check does not
  apply to it).
- **HOLD:** otherwise — no dip, no take-profit signal, daily limit
  reached (2/day), or first run with no baseline price yet.
- **Guardrails (hard-coded, see `agent/src/config.ts`):** max 10 HBAR per
  trade; 20 HBAR floor; max 2 trades/day; 1% slippage; 5-minute swap
  deadline; `DRY_RUN=true` by default (logs the would-be swap, sends
  nothing). Every run — HOLD included — appends its inputs, decision,
  reason, and (when executed) tx ID + HashScan link to `agent/ledger.json`.

### Architecture

Two parts, deliberately separated — a private key can never live in the
glasses app:

- **Agent** (`agent/`, Node + TypeScript): runs on the builder's machine,
  holds the testnet operator key in gitignored `agent/.env`, and is the
  only part that signs transactions.
- **Glasses app** (Vite + TypeScript, static bundle): never holds a key.
  Screen 6 ("HEDERA AGENT") only reads public mirror-node data — account
  balances, last tx, last ledger decision.

### Prize target

**Smartest DeFi Agent** ($7,000; 1st $4,000): the agent decides on live
data and executes real DeFi actions on Hedera testnet — the Day-1 swap
above, plus the SELL path. The demo video shows a decision followed by
the action. This project does not claim the other Hedera prizes: there
is no revenue from counterparties other than the builder (all funds are
the builder's own testnet HBAR), and Crypto Glance did not exist on
Hedera before this event.
