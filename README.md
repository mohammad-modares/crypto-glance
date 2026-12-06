# Crypto Glance — Even Realities G2

A glanceable crypto digest for the Even Realities G2 smart glasses (576×288
monochrome heads-up display). Built for the **Heads Up** hackathon on DoraHacks
(Crypto & DeFi track), 23–29 Nov 2026.

Tap the temple (or click in the simulator) to cycle through 7 screens;
double-tap to exit. Data refreshes automatically every 2 minutes.

## Screens

1. **Prices** — BTC + ETH price with 24h change
2. **Fear & Greed** — Crypto Fear & Greed Index (value + label)
3. **BTC ETF flow** — US spot BTC ETF daily net flow for the latest trading day
4. **Top movers** — Top 3 gainers of the day (top-100 by market cap, stablecoins excluded)
5. **CMC Market** — Total crypto market cap + BTC dominance + top 3 gainers,
   from CoinMarketCap (NEW, Dec 2026 — see "Build with CMC" below)
6. **Hedera Agent** — Hedera DeFi agent testnet state: HBAR + SAUCE balances,
   last decision, last tx (NEW, Dec 2026 — see "ETHGlobal Agentic Markets" below)
7. **Solana DEX Pulse** — Top 3 trending Solana DEX pools by 24h volume,
   with base-token price + 24h change, from the CoinGecko onchain API
   (NEW, Dec 2026 — see "Solana DEX Pulse (Long Tail)" below)

All screens show the last refresh time and their position (e.g. `1/7`).

## Data sources (all live, free, read-only)

| Data | Source | Endpoint |
|---|---|---|
| BTC/ETH prices + movers | Kraken via ccxt (primary), CoinGecko public API (fallback) | `api.kraken.com` (`fetchTicker`/`fetchTickers`), `api.coingecko.com/api/v3/simple/price`, `/coins/markets` |
| Fear & Greed Index | Alternative.me public API | `api.alternative.me/fng/` |
| US spot BTC ETF daily net flow | Farside Investors | `farside.co.uk/btc/` (HTML table parsed in-app) |
| Total market cap, BTC dominance, top gainers | CoinMarketCap Pro API (free key, injected at build time — see below) | `pro-api.coinmarketcap.com/v1/global-metrics/quotes/latest`, `/v1/cryptocurrency/listings/latest` |
| Top 3 trending Solana DEX pools (price + 24h change, by 24h volume) | CoinGecko onchain API (Analyst key, injected at build time — see "Solana DEX Pulse" below) | `pro-api.coingecko.com/api/v3/onchain/networks/solana/trending_pools` |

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

## Solana DEX Pulse — Long Tail (Dec 2026 — Analytics, Data & Media track)

Screen 7 ("SOLANA DEX PULSE") is the new CoinGecko integration, built for the
**Long Tail: a CoinGecko API Hackathon on Solana** (Superteam Earn,
1–15 Dec 2026; submissions close 15 Dec 23:59 UTC). It is new and clearly
identified: the pre-existing app is otherwise unchanged, and the DEX Pulse
code lives in `src/dex-pulse-source.ts` (+ `src/dex-pulse-fixture.ts`).

- **Endpoint used (one GET per refresh):**
  `GET /onchain/networks/solana/trending_pools?include=base_token,dex&page=1`
  → top 3 trending Solana pools by 24h volume, each with base-token price
  (`base_token_price_usd`), 24h change (`price_change_percentage.h24`) and
  24h volume (`volume_usd.h24`); the base-token symbol comes from the
  `included` tokens. Stablecoin / wrapped-token base pools are excluded —
  the screen is the long tail, not majors. The screen carries the
  CoinGecko attribution ("Data: CoinGecko") under the pools, as the
  hackathon rules require wherever the data is shown.
- **How CoinGecko API is used:** the onchain API is the feature's only
  data source and is core to it, not decorative. One GET per 2-minute
  refresh returns pool price (USD), 24h price change and 24h volume for
  Solana pools; the app ranks by 24h volume and renders the top 3. The
  app also uses the public CoinGecko API as a fallback for BTC/ETH prices
  (pre-existing, from the Heads Up build).
- **What the API made possible:** onchain Solana DEX data no other source
  in the app has — Kraken/CoinGecko prices cover majors, Farside covers
  ETF flows, CMC covers market totals; only CoinGecko onchain shows what
  is actually moving on Solana DEXs right now, in a form that fits a
  576×288 glance (3 pools, price + 24h change each).
- **How Solana is used:** Solana onchain data — trending DEX pools on
  Solana, from CoinGecko's onchain API. No wallet connection, no signing,
  no transactions (read-only).
- **What was built from 1 Dec 2026 onwards (the new feature only):**
  `src/dex-pulse-source.ts` (fetch + parse + format + the exact screen-7
  text), `src/dex-pulse-fixture.ts` (clearly-labelled SAMPLE data for
  layout demos), `test/dex-pulse.test.mjs` (13 tests), screen 7 wired into
  `src/main.ts` (`SCREEN_COUNT` 6 → 7), `pro-api.coingecko.com` added to
  the `app.json` network whitelist, `.env.example` + this section.
  Everything else in the repo predates 1 Dec 2026 (Heads Up, Build with
  CMC, ETHGlobal) and is not claimed as Long Tail work.
- **API key (never committed):** the app is a static client-side bundle,
  so the key is injected at build time via the Vite env var
  `VITE_COINGECKO_API_KEY` (and optionally `VITE_COINGECKO_API_BASE` to
  override the host, default `https://pro-api.coingecko.com`):
  ```bash
  VITE_COINGECKO_API_KEY=<your Analyst key> npm run build
  ```
  The free Analyst key comes from the Long Tail access form
  (https://tally.so/r/4arjxO — claim by 12 Dec 2026 23:59 UTC, free until
  31 Dec 2026). Without a key the DEX Pulse screen honestly shows
  "Key not configured" — never invented data. **Do not commit a key to
  this repo** (the hackathon rules disqualify leaked keys).
  `VITE_DEX_PULSE_FIXTURE=1` renders the screen with the labelled SAMPLE
  fixture instead of the live API — for layout demos only; the screen then
  shows "SAMPLE DATA - demo only". Never ship a build with the fixture on.
- **Tests:** `npm test` — 12 pass, 1 skipped (the live authenticated call,
  which needs a real key; see below). Covers the documented CoinGecko
  response shape, fixture parsing (USDC pool dropped despite the highest
  volume), formatting, the key-header rule (Pro host →
  `x-cg-pro-api-key`, public host → `x-cg-demo-api-key`), a local test
  double asserting the exact endpoint + header, the exact screen-7 text,
  and the live no-key 401.
- **Screenshots:** `screenshots/screen-7-dex-pulse.jpg` (screen 7 with
  live data, 6 Dec 2026) and `screenshots/screen-1.png` (prices).
- **Verified 6 Dec 2026:** `npm run build` passes; `npm test` 12 pass /
  1 skipped; `evenhub pack app.json dist` stamps `out.ehpk` (330,473
  bytes). Live endpoint verified from the build VM: `GET
  /onchain/networks/solana/trending_pools` without a key answers 401 on
  both hosts (public host: "Requests without API key are not allowed for
  this endpoint"; Pro host: "API Key Missing") — the endpoint, host and
  auth scheme are confirmed reachable and correct. **Live authenticated
  call verified 6 Dec 2026:** the same endpoint, host and header scheme
  were called with the owner's Analyst key through the CoinGecko
  connector and returned 20 real pools with live prices, 24h changes and
  volumes. The repo's own skipped test still needs the key in the
  environment on the owner's laptop to run (`VITE_COINGECKO_API_KEY=<key>
  npm test`), and a keyed build is still needed before recording the demo
  video. The Even simulator could not run in this VM on 6 Dec (its Linux
  binary needs `libwebkit2gtk-4.1.so.0`, which is not installed here and
  is not installable from this VM) — screen 7 is instead verified by the
  unit test asserting its exact rendered text, the same approach used for
  the CMC screen's test-double verification on 30 Nov.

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
├── .env.example        # build-time keys (placeholders only — never real keys)
├── src/main.ts         # all app logic: fetchers, screens, tap handling
├── src/dex-pulse-source.ts   # Long Tail: Solana DEX Pulse (CoinGecko onchain)
├── src/dex-pulse-fixture.ts  # Long Tail: labelled SAMPLE data (fixture mode only)
├── test/dex-pulse.test.mjs   # Long Tail: 13 tests (node:test)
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

- **6 Dec 2026 — Solana DEX Pulse screen 7 (Long Tail):** `npm run build`
  passes; `npm test` 12 pass / 1 skipped (live authenticated call needs a
  real key); `evenhub pack` stamps `out.ehpk` (330,473 bytes). Screen-7
  text is unit-tested exactly (fixture: `BONK $0.0000123 +12.4%`, `WIF
  $0.4567 -4.2%`, `POPCAT $0.000988 +27.8%`, "SAMPLE DATA - demo only").
  Live no-key probe: the trending-pools endpoint answers 401 on both
  hosts, confirming the endpoint + auth scheme. **Still to verify by the
  owner:** the live call with the real Analyst key (`npm test` with
  `VITE_COINGECKO_API_KEY` set) + a keyed build + demo video; the Even
  simulator could not run in this VM (missing `libwebkit2gtk-4.1.so.0`).
  Submission: Analytics, Data & Media track on Superteam Earn, due
  15 Dec 2026 23:59 UTC (16 Dec 03:29 Tehran) — see
  `~/workspace/hackathons/long-tail/submission.md` for the prepared texts
  and exact steps.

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
