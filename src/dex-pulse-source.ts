/**
 * Solana DEX Pulse — "Long Tail" hackathon integration (NEW, Dec 2026).
 *
 * Track: Analytics, Data & Media. Adds a 7th screen to Crypto Glance
 * ("SOLANA DEX PULSE"): the top 3 trending Solana DEX pools by 24h
 * volume, with base-token price and 24h change — the glanceable slice
 * of Solana's long tail, powered by the CoinGecko onchain API.
 *
 * Endpoint used (one GET per refresh):
 *   GET /onchain/networks/solana/trending_pools?include=base_token,dex&page=1
 *       → data[].attributes: base_token_price_usd, price_change_percentage.h24,
 *         volume_usd.h24, name ("FOO / SOL 0.3%"); relationships.base_token
 *         → included[] token attributes.symbol.
 * Response shape verified against CoinGecko's own API docs
 * (coingecko.com/en/api/dex — "Discover Trending Pools" example) and
 * against the live endpoint (6 Dec 2026: without a key both hosts
 * answer 401 — api.coingecko.com "Requests without API key are not
 * allowed for this endpoint", pro-api.coingecko.com "API Key Missing").
 * The live call with a real key is still to be verified by the owner
 * (the Analyst key was emailed, not handed to this build; see README).
 *
 * API key: the app is a static client-side bundle, so the key is injected
 * AT BUILD TIME via the Vite env var VITE_COINGECKO_API_KEY — it is NEVER
 * committed to this public repo (the hackathon rules disqualify leaked
 * keys). Build with:
 *   VITE_COINGECKO_API_KEY=<your Analyst key> npm run build
 * The free Analyst key comes from the Long Tail access form
 * (https://tally.so/r/4arjxO — claim by 12 Dec 2026 23:59 UTC, free
 * until 31 Dec 2026). Without a key the DEX Pulse screen honestly shows
 * "Key not configured" — never invented data.
 *
 * Host: the Analyst plan is a Pro API key, so the default base is
 * https://pro-api.coingecko.com with header `x-cg-pro-api-key`.
 * VITE_COINGECKO_API_BASE overrides the host (e.g. for the public host
 * https://api.coingecko.com, the header switches to `x-cg-demo-api-key`).
 *
 * Fixture mode: VITE_DEX_PULSE_FIXTURE=1 makes the screen render the
 * clearly-labelled SAMPLE data in src/dex-pulse-fixture.ts instead of
 * calling the API — for demoing the screen layout without a key only.
 * The screen then shows "SAMPLE DATA - demo only" so sample numbers are
 * never mistaken for live data. Never ship a build with the fixture on.
 *
 * Read-only: no wallet, no signing, no trading — one GET per refresh.
 * CoinGecko attribution: the screen shows "Data: CoinGecko" under the
 * pools (required by the hackathon rules wherever the data is shown).
 */

export interface DexPool {
  symbol: string // base-token symbol, e.g. "BONK"
  priceUsd: number | null
  change24h: number | null
  volume24hUsd: number | null
  dexId: string | null // e.g. "raydium"
  poolName: string | null // e.g. "BONK / SOL"
}

export const DEX_PULSE_POOL_LIMIT = 3

const FETCH_TIMEOUT_MS = 12000

// Stablecoins / wrapped majors are not "the long tail": a trending pool
// whose BASE token is one of these is skipped (same list as main.ts).
const EXCLUDED_BASE_SYMBOLS = new Set([
  'usdt', 'usdc', 'dai', 'usde', 'usds', 'fdusd', 'tusd', 'pyusd', 'usdp',
  'usdt0', 'usdc.e',
  'wbtc', 'weth', 'steth', 'weeth', 'cbeth', 'reth', 'wsteth',
  'sol', 'wsol', // a SOL-quoted pool's base is the token, not SOL itself
])

/** Header the key travels under depends on the host (CoinGecko's rule). */
export function apiKeyHeaderForBase(base: string): 'x-cg-pro-api-key' | 'x-cg-demo-api-key' {
  return base.includes('pro-api.coingecko.com') ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'
}

export function defaultDexPulseBase(): string {
  return 'https://pro-api.coingecko.com'
}

function toFiniteNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN
  return Number.isFinite(n) ? n : null
}

interface TrendingPoolAttributes {
  name?: string
  base_token_price_usd?: string | number | null
  price_change_percentage?: { h24?: string | number | null }
  volume_usd?: { h24?: string | number | null }
}

interface TrendingPoolItem {
  relationships?: {
    base_token?: { data?: { id?: string } }
    dex?: { data?: { id?: string } }
  }
  attributes?: TrendingPoolAttributes
}

interface IncludedToken {
  id?: string
  type?: string
  attributes?: { symbol?: string }
}

interface TrendingPoolsResponse {
  data?: TrendingPoolItem[]
  included?: IncludedToken[]
}

/**
 * Pure parser: CoinGecko trending-pools JSON → top pools by 24h volume.
 * Symbol resolution: the `included` base token first; fallback is the
 * token before " / " in the pool name ("BONK / SOL" → "BONK").
 * Pools with no usable price AND no 24h change, or a stablecoin/wrapped
 * base token, are dropped. Sorted by 24h volume, top 3.
 */
export function parseTrendingPools(json: unknown): DexPool[] {
  if (!json || typeof json !== 'object') return []
  const res = json as TrendingPoolsResponse
  if (!Array.isArray(res.data)) return []
  const symbols = new Map<string, string>()
  for (const inc of res.included ?? []) {
    if (inc?.type === 'token' && typeof inc.id === 'string' && typeof inc.attributes?.symbol === 'string') {
      symbols.set(inc.id, inc.attributes.symbol.toUpperCase())
    }
  }
  const pools: DexPool[] = []
  for (const item of res.data) {
    const attrs = item?.attributes ?? {}
    const tokenId = item?.relationships?.base_token?.data?.id
    let symbol = tokenId ? symbols.get(tokenId) : undefined
    let poolName: string | null = null
    if (typeof attrs.name === 'string' && attrs.name.length > 0) {
      const base = attrs.name.split(' / ')[0]?.trim()
      poolName = attrs.name
      if (!symbol && base) symbol = base.toUpperCase()
    }
    if (!symbol) continue
    if (EXCLUDED_BASE_SYMBOLS.has(symbol.toLowerCase())) continue
    const priceUsd = toFiniteNumber(attrs.base_token_price_usd)
    const change24h = toFiniteNumber(attrs.price_change_percentage?.h24)
    const volume24hUsd = toFiniteNumber(attrs.volume_usd?.h24)
    if (priceUsd === null && change24h === null) continue
    pools.push({
      symbol,
      priceUsd,
      change24h,
      volume24hUsd,
      dexId: typeof item?.relationships?.dex?.data?.id === 'string' ? item.relationships.dex.data.id : null,
      poolName,
    })
  }
  pools.sort((a, b) => (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1))
  return pools.slice(0, DEX_PULSE_POOL_LIMIT)
}

/** Glanceable price: $12.34, $0.1234, or $0.00004436 for long-tail dust. */
export function formatDexPrice(v: number | null): string {
  if (v === null) return '--'
  if (v >= 1000) return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (v >= 1) return '$' + v.toFixed(2)
  if (v >= 0.01) return '$' + v.toFixed(4)
  return '$' + v.toPrecision(3)
}

/** Glanceable volume: $536.5M, $1.23B, $45.2K. */
export function formatDexVolume(v: number | null): string {
  if (v === null) return '--'
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
  return `$${Math.round(v)}`
}

/** 24h change with sign, one decimal: +12.4%, -4.2%. */
export function formatDexChange(v: number | null): string {
  if (v === null) return '--'
  const sign = v >= 0 ? '+' : ''
  return `${sign}${v.toFixed(1)}%`
}

/**
 * The exact 576x288 screen text for screen 7. Pure function so the
 * screen content is unit-testable without the Even bridge — the app
 * renders exactly what this returns. `updated` is "HH:MM".
 */
export function renderDexPulseScreen(pools: DexPool[], sample: boolean, updated: string): string {
  const lines = ['SOLANA DEX PULSE']
  if (pools.length === 0) {
    lines.push('Pools unavailable')
  } else {
    for (const pool of pools) {
      lines.push(`${pool.symbol}  ${formatDexPrice(pool.priceUsd)}  ${formatDexChange(pool.change24h)}`)
    }
  }
  // CoinGecko attribution (hackathon rule) — or the SAMPLE DATA label.
  lines.push(sample ? 'SAMPLE DATA - demo only' : 'Data: CoinGecko')
  lines.push(`Updated ${updated}  7/7`)
  lines.push('Tap: back to start')
  return lines.join('\n')
}

export function renderDexPulseNotConfigured(updated: string): string {
  return [
    'SOLANA DEX PULSE',
    'Key not configured',
    'Set VITE_COINGECKO_API_KEY',
    'at build time',
    `Updated ${updated}  7/7`,
    'Tap: back to start',
  ].join('\n')
}

export interface DexPulseConfig {
  base: string
  apiKey: string
  fetchImpl?: typeof fetch
}

/**
 * One live CoinGecko onchain call. Throws on any failure — the caller
 * marks the 'dex-pulse' source failed and the screen says so honestly.
 */
export async function fetchDexPulse(config: DexPulseConfig): Promise<DexPool[]> {
  const fetchImpl = config.fetchImpl ?? fetch
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    const url =
      `${config.base.replace(/\/$/, '')}/api/v3/onchain/networks/solana/trending_pools` +
      '?include=base_token,dex&page=1'
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers: {
        [apiKeyHeaderForBase(config.base)]: config.apiKey,
        Accept: 'application/json',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parseTrendingPools(await res.json())
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------- Vite wiring

function readViteEnv(): Record<string, string | undefined> {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    return env ?? {}
  } catch {
    return {}
  }
}

export function isDexPulseConfigured(): boolean {
  const key = readViteEnv().VITE_COINGECKO_API_KEY
  return typeof key === 'string' && key.length > 0
}

export function isDexPulseFixture(): boolean {
  return readViteEnv().VITE_DEX_PULSE_FIXTURE === '1'
}

/** Live call using the build-time env (throws when no key is set). */
export async function fetchDexPulseFromEnv(): Promise<DexPool[]> {
  const env = readViteEnv()
  const apiKey = env.VITE_COINGECKO_API_KEY
  if (!apiKey) {
    throw new Error('CoinGecko API key not configured (set VITE_COINGECKO_API_KEY at build time)')
  }
  return fetchDexPulse({ base: env.VITE_COINGECKO_API_BASE || defaultDexPulseBase(), apiKey })
}
