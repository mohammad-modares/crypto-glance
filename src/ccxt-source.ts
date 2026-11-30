/**
 * Kraken-backed prices + top movers via ccxt (public endpoints only).
 *
 * Primary source for the Prices and Top Movers screens; the existing
 * CoinGecko fetchers in main.ts stay as fallback. If Kraken fails AND
 * CoinGecko fails, the screen shows "unavailable" — never invented data.
 *
 * Read-only: no API keys, no accounts, no orders — only fetchTicker and
 * fetchTickers against https://api.kraken.com. That host MUST be added to
 * the network whitelist in app.json or the glasses runtime blocks the
 * fetch (the whitelist currently allows only CoinGecko, Alternative.me
 * and Farside).
 *
 * Kraken was chosen over Binance because Binance's public API returns 451
 * from some egress networks (geo-blocked); Kraken works. ccxt is imported
 * as a named import so Vite/Rollup can tree-shake the other ~100
 * exchanges out of the bundle (ccxt ships "sideEffects": false) — check
 * the dist size after `npm run build`.
 */
import { kraken as Kraken, type Ticker } from 'ccxt'

export interface KrakenPriceSnapshot {
  btcPrice: number | null
  btcChange24h: number | null
  ethPrice: number | null
  ethChange24h: number | null
}

export interface KrakenMover {
  symbol: string
  change24h: number
}

const KRAKEN_TIMEOUT_MS = 12000
const MOVERS_LIMIT = 3

function createKraken(): Kraken {
  return new Kraken({ enableRateLimit: true, timeout: KRAKEN_TIMEOUT_MS })
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * BTC + ETH price and 24h change from Kraken public tickers.
 * Throws on any failure — the caller falls back to CoinGecko.
 */
export async function fetchKrakenPrices(): Promise<KrakenPriceSnapshot> {
  const exchange = createKraken()
  try {
    const [btc, eth] = await Promise.all([
      exchange.fetchTicker('BTC/USD'),
      exchange.fetchTicker('ETH/USD'),
    ])
    return {
      btcPrice: toFiniteNumber(btc.last),
      btcChange24h: toFiniteNumber(btc.percentage),
      ethPrice: toFiniteNumber(eth.last),
      ethChange24h: toFiniteNumber(eth.percentage),
    }
  } finally {
    await exchange.close().catch(() => undefined)
  }
}

/**
 * Top 3 gainers of the day on Kraken (USD pairs only; stablecoins and
 * wrapped tokens excluded via the caller's set — same list as main.ts).
 * Throws on any failure — the caller falls back to CoinGecko.
 */
export async function fetchKrakenMovers(
  excludedSymbols: ReadonlySet<string>,
): Promise<KrakenMover[]> {
  const exchange = createKraken()
  try {
    const tickers = await exchange.fetchTickers()
    const ranked = Object.values(tickers)
      .filter(
        (t): t is Ticker & { symbol: string; percentage: number } =>
          typeof t.symbol === 'string' &&
          typeof t.percentage === 'number' &&
          Number.isFinite(t.percentage) &&
          t.symbol.endsWith('/USD') &&
          !excludedSymbols.has(t.symbol.split('/')[0].toLowerCase()),
      )
      .sort((a, b) => b.percentage - a.percentage)
      .slice(0, MOVERS_LIMIT)
    return ranked.map((t) => ({
      symbol: t.symbol.split('/')[0].toUpperCase(),
      change24h: t.percentage,
    }))
  } finally {
    await exchange.close().catch(() => undefined)
  }
}
