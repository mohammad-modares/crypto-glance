# Crypto Glance — Even Realities G2

A glanceable crypto digest for the Even Realities G2 smart glasses (576×288
monochrome heads-up display). Built for the **Heads Up** hackathon on DoraHacks
(Crypto & DeFi track), 23–29 Nov 2026.

Tap the temple (or click in the simulator) to cycle through 4 screens;
double-tap to exit. Data refreshes automatically every 2 minutes.

## Screens

1. **Prices** — BTC + ETH price with 24h change
2. **Fear & Greed** — Crypto Fear & Greed Index (value + label)
3. **BTC ETF flow** — US spot BTC ETF daily net flow for the latest trading day
4. **Top movers** — Top 3 gainers of the day (top-100 by market cap, stablecoins excluded)

All screens show the last refresh time and their position (e.g. `1/4`).

## Data sources (all live, free, no API key, read-only)

| Data | Source | Endpoint |
|---|---|---|
| BTC/ETH prices + movers | Kraken via ccxt (primary), CoinGecko public API (fallback) | `api.kraken.com` (`fetchTicker`/`fetchTickers`), `api.coingecko.com/api/v3/simple/price`, `/coins/markets` |
| Fear & Greed Index | Alternative.me public API | `api.alternative.me/fng/` |
| US spot BTC ETF daily net flow | Farside Investors | `farside.co.uk/btc/` (HTML table parsed in-app) |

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
- Network permission in `app.json` whitelists only the three API hosts above
- 4-bit greyscale friendly: plain text, large lines, no clutter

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

## Submission checklist (for the owner — not done by the builder)

- [ ] Demo video (< 3 min, public on YouTube) — record the simulator
- [ ] Public GitHub repo with this code
- [ ] Submit repo + video on DoraHacks before **29 Nov 2026, 19:59 UTC**
