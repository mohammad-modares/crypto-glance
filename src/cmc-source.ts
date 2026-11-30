/**
 * CoinMarketCap Pro API — "Build with CMC" integration (NEW, Dec 2026).
 *
 * Track: Data and Visualisation. Adds a 5th screen to Crypto Glance
 * ("CMC MARKET"): total crypto market cap + BTC dominance + the day's
 * top gainers, all from CoinMarketCap — data the other sources cannot
 * provide (Kraken/CoinGecko give prices, Alternative.me gives sentiment,
 * Farside gives ETF flows; only CMC gives market-wide totals).
 *
 * Endpoints used (both on the free Basic plan, no card):
 *   GET /v1/global-metrics/quotes/latest
 *       → data.quote.USD.total_market_cap, data.btc_dominance
 *   GET /v1/cryptocurrency/listings/latest?limit=100&sort=percent_change_24h&sort_dir=desc
 *       → top gainers by 24h change (stablecoins / wrapped tokens excluded)
 *
 * API key: the app is a static client-side bundle, so the key is injected
 * AT BUILD TIME via the Vite env var VITE_CMC_API_KEY — it is NEVER
 * committed to this public repo (CMC's rules: "Do not commit keys to your
 * public repo. We will ask you to rotate it and it will count against
 * code quality"). Build with:
 *   VITE_CMC_API_KEY=<your free key> npm run build
 * The free key comes from a CoinMarketCap API account
 * (https://coinmarketcap.com/api — free, no card); hackathon participants
 * are upgraded to the Startup tier once registered on DoraHacks with the
 * matching CMC account email.
 *
 * VITE_CMC_API_BASE overrides the API host (default
 * https://pro-api.coinmarketcap.com) — used for the sandbox host and for
 * local testing against a test double. Without a key the CMC screen shows
 * "key not configured" instead of failing — never invented data.
 *
 * Read-only: no accounts, no orders, no trading — two GETs per refresh.
 */
const CMC_API_BASE: string =
  import.meta.env.VITE_CMC_API_BASE || 'https://pro-api.coinmarketcap.com'
const CMC_API_KEY: string | undefined =
  import.meta.env.VITE_CMC_API_KEY || undefined

export interface CMCMover {
  symbol: string
  change24h: number
}

export interface CMCOverview {
  totalMarketCapUsd: number | null
  btcDominance: number | null
  gainers: CMCMover[]
}

export function isCMCConfigured(): boolean {
  return typeof CMC_API_KEY === 'string' && CMC_API_KEY.length > 0
}

const CMC_TIMEOUT_MS = 12000
const GAINERS_LIMIT = 3

function toFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

async function fetchCMC<T>(path: string): Promise<T> {
  if (!CMC_API_KEY) {
    throw new Error('CMC API key not configured (set VITE_CMC_API_KEY at build time)')
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), CMC_TIMEOUT_MS)
  try {
    const res = await fetch(`${CMC_API_BASE}${path}`, {
      signal: ctrl.signal,
      headers: {
        'X-CMC_PRO_API_KEY': CMC_API_KEY,
        Accept: 'application/json',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

interface CMCGlobalMetricsResponse {
  data?: {
    btc_dominance?: number
    quote?: { USD?: { total_market_cap?: number } }
  }
}

interface CMCListing {
  symbol?: string
  quote?: { USD?: { percent_change_24h?: number | null } }
}

interface CMCListingsResponse {
  data?: CMCListing[]
}

/**
 * Total market cap + BTC dominance + top 3 gainers from CoinMarketCap.
 * Throws on any failure — the caller marks the 'cmc' source failed.
 */
export async function fetchCMCOverview(
  excludedSymbols: ReadonlySet<string>,
): Promise<CMCOverview> {
  const [metrics, listings] = await Promise.all([
    fetchCMC<CMCGlobalMetricsResponse>('/v1/global-metrics/quotes/latest'),
    fetchCMC<CMCListingsResponse>(
      '/v1/cryptocurrency/listings/latest?limit=100&sort=percent_change_24h&sort_dir=desc',
    ),
  ])
  const gainers = (listings.data ?? [])
    .filter(
      (c): c is { symbol: string; quote: { USD: { percent_change_24h: number } } } =>
        typeof c.symbol === 'string' &&
        typeof c.quote?.USD?.percent_change_24h === 'number' &&
        Number.isFinite(c.quote.USD.percent_change_24h) &&
        !excludedSymbols.has(c.symbol.toLowerCase()),
    )
    .sort((a, b) => b.quote.USD.percent_change_24h - a.quote.USD.percent_change_24h)
    .slice(0, GAINERS_LIMIT)
    .map((c) => ({
      symbol: c.symbol.toUpperCase(),
      change24h: c.quote.USD.percent_change_24h,
    }))
  return {
    totalMarketCapUsd: toFiniteNumber(metrics.data?.quote?.USD?.total_market_cap),
    btcDominance: toFiniteNumber(metrics.data?.btc_dominance),
    gainers,
  }
}
