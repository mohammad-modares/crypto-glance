/**
 * Crypto Glance — glanceable crypto digest for Even Realities G2 glasses.
 *
 * Heads Up hackathon (DoraHacks), Crypto & DeFi track.
 * One 576x288 text container; tap cycles through 7 screens, double-tap exits.
 * Screen 6 ("HEDERA AGENT", NEW for ETHGlobal Agentic Markets, Dec 2026)
 * shows the Hedera DeFi agent's testnet state, read-only from the
 * Hedera testnet mirror node — see src/hedera-agent-source.ts.
 * Screen 7 ("SOLANA DEX PULSE", NEW for Long Tail, Dec 2026) shows the
 * top 3 trending Solana DEX pools by 24h volume from the CoinGecko
 * onchain API — see src/dex-pulse-source.ts.
 * All data is REAL live data from free public APIs (no keys, read-only):
 *   - Prices + top movers: Kraken via ccxt (CoinGecko public API as fallback)
 *   - Fear & Greed: Alternative.me public API
 *   - US spot BTC ETF daily net flow: Farside Investors (farside.co.uk/btc)
 *   - Market totals + CMC top gainers: CoinMarketCap Pro API (NEW, Dec 2026,
 *     "Build with CMC" hackathon, Data and Visualisation track — key injected
 *     at build time via VITE_CMC_API_KEY, never committed; see src/cmc-source.ts)
 * If a source fails, the screen shows "unavailable" — never invented data.
 */
import { fetchKrakenMovers, fetchKrakenPrices } from './ccxt-source.js'
import { fetchCMCOverview, isCMCConfigured } from './cmc-source.js'
import {
  fetchDexPulseFromEnv,
  isDexPulseConfigured,
  isDexPulseFixture,
  renderDexPulseNotConfigured,
  renderDexPulseScreen,
  type DexPool,
} from './dex-pulse-source.js'
import { sampleDexPools } from './dex-pulse-fixture.js'
import { fetchHederaAgentState, fetchLedgerDecision, shortTxId } from './hedera-agent-source.js'
import {
  waitForEvenAppBridge,
  TextContainerProperty,
  TextContainerUpgrade,
  CreateStartUpPageContainer,
  OsEventTypeList,
  EventSourceType,
} from '@evenrealities/even_hub_sdk'

// ---------------------------------------------------------------- data types

interface Mover {
  symbol: string
  change24h: number
}

interface MarketData {
  btcPrice: number | null
  btcChange24h: number | null
  ethPrice: number | null
  ethChange24h: number | null
  fearGreed: number | null
  fearGreedLabel: string | null
  etfFlowUsdM: number | null // latest trading day total net flow, USD millions
  etfDate: string | null // e.g. "25 Nov 2026"
  movers: Mover[]
  cmcTotalMcapUsd: number | null // CoinMarketCap total market cap, USD
  cmcBtcDominance: number | null // CoinMarketCap BTC dominance, %
  cmcGainers: Mover[] // CoinMarketCap top gainers, 24h
  cmcConfigured: boolean // true when a CMC key was injected at build time
  hederaHbar: number | null // agent account HBAR (testnet mirror node)
  hederaSauce: number | null // agent account SAUCE (testnet mirror node)
  hederaLastTx: string | null // last tx id, short form, or null
  hederaLastDecision: string | null // BUY | SELL | HOLD from ledger.json, or null
  hederaAvailable: boolean // false when the mirror node read failed
  dexPools: DexPool[] // top 3 trending Solana DEX pools by 24h volume (CoinGecko onchain)
  dexConfigured: boolean // true when a CoinGecko key was injected at build time
  dexSample: boolean // true when the screen shows labelled SAMPLE fixture data (no key)
  updatedAt: Date | null
  failedSources: string[]
}

const EMPTY_DATA: MarketData = {
  btcPrice: null,
  btcChange24h: null,
  ethPrice: null,
  ethChange24h: null,
  fearGreed: null,
  fearGreedLabel: null,
  etfFlowUsdM: null,
  etfDate: null,
  movers: [],
  cmcTotalMcapUsd: null,
  cmcBtcDominance: null,
  cmcGainers: [],
  cmcConfigured: false,
  hederaHbar: null,
  hederaSauce: null,
  hederaLastTx: null,
  hederaLastDecision: null,
  hederaAvailable: false,
  dexPools: [],
  dexConfigured: false,
  dexSample: false,
  updatedAt: null,
  failedSources: [],
}

// Stablecoins and wrapped tokens are excluded from "top movers".
const EXCLUDED_SYMBOLS = new Set([
  'usdt', 'usdc', 'dai', 'usde', 'usds', 'fdusd', 'tusd', 'pyusd', 'usdp',
  'wbtc', 'weth', 'steth', 'weeth', 'cbeth', 'reth', 'wsteth',
])

// ---------------------------------------------------------------- fetchers

async function fetchJson<T>(url: string, timeoutMs = 12000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

interface CoinGeckoPrice {
  bitcoin?: { usd?: number; usd_24h_change?: number }
  ethereum?: { usd?: number; usd_24h_change?: number }
}

async function fetchPrices(data: MarketData): Promise<void> {
  try {
    const snap = await fetchKrakenPrices()
    if (snap.btcPrice !== null) data.btcPrice = snap.btcPrice
    if (snap.btcChange24h !== null) data.btcChange24h = snap.btcChange24h
    if (snap.ethPrice !== null) data.ethPrice = snap.ethPrice
    if (snap.ethChange24h !== null) data.ethChange24h = snap.ethChange24h
    if (data.btcPrice !== null && data.ethPrice !== null) {
      console.log('[crypto-glance] prices via Kraken (ccxt)')
      return
    }
    console.warn('[crypto-glance] Kraken prices partial, falling back to CoinGecko')
  } catch (err) {
    console.warn('[crypto-glance] Kraken prices failed, falling back to CoinGecko:', err)
  }
  try {
    const json = await fetchJson<CoinGeckoPrice>(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true',
    )
    if (typeof json.bitcoin?.usd === 'number') data.btcPrice = json.bitcoin.usd
    if (typeof json.bitcoin?.usd_24h_change === 'number') data.btcChange24h = json.bitcoin.usd_24h_change
    if (typeof json.ethereum?.usd === 'number') data.ethPrice = json.ethereum.usd
    if (typeof json.ethereum?.usd_24h_change === 'number') data.ethChange24h = json.ethereum.usd_24h_change
  } catch (err) {
    console.warn('[crypto-glance] CoinGecko prices failed:', err)
    data.failedSources.push('prices')
  }
}

interface FngResponse {
  data?: { value?: string; value_classification?: string }[]
}

async function fetchFearGreed(data: MarketData): Promise<void> {
  try {
    const json = await fetchJson<FngResponse>('https://api.alternative.me/fng/?limit=1')
    const row = json.data?.[0]
    if (row && typeof row.value === 'string') {
      const v = Number(row.value)
      if (Number.isFinite(v)) data.fearGreed = v
    }
    if (row && typeof row.value_classification === 'string') {
      data.fearGreedLabel = row.value_classification
    }
  } catch (err) {
    console.warn('[crypto-glance] Fear & Greed failed:', err)
    data.failedSources.push('fear-greed')
  }
}

interface CoinMarket {
  symbol?: string
  price_change_percentage_24h?: number | null
}

async function fetchMovers(data: MarketData): Promise<void> {
  try {
    const movers = await fetchKrakenMovers(EXCLUDED_SYMBOLS)
    if (movers.length > 0) {
      data.movers = movers
      console.log('[crypto-glance] movers via Kraken (ccxt)')
      return
    }
    console.warn('[crypto-glance] Kraken movers empty, falling back to CoinGecko')
  } catch (err) {
    console.warn('[crypto-glance] Kraken movers failed, falling back to CoinGecko:', err)
  }
  try {
    const json = await fetchJson<CoinMarket[]>(
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&price_change_percentage=24h',
    )
    const ranked = json
      .filter(
        (c): c is { symbol: string; price_change_percentage_24h: number } =>
          typeof c.symbol === 'string' &&
          typeof c.price_change_percentage_24h === 'number' &&
          Number.isFinite(c.price_change_percentage_24h) &&
          !EXCLUDED_SYMBOLS.has(c.symbol.toLowerCase()),
      )
      .sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h)
      .slice(0, 3)
    data.movers = ranked.map((c) => ({
      symbol: c.symbol.toUpperCase(),
      change24h: c.price_change_percentage_24h,
    }))
  } catch (err) {
    console.warn('[crypto-glance] CoinGecko movers failed:', err)
    data.failedSources.push('movers')
  }
}

// Farside publishes a plain HTML table. A row looks like:
//   <tr><td>25 Nov 2026</td><td>(329.7)</td>...<td>(453.0)</td></tr>
// Parentheses mean a negative (outflow). The LAST numeric cell is the
// daily total net flow in US$m. We take the most recent dated row.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseFarsideNumber(cell: string): number | null {
  const t = cell.trim()
  if (!t) return null
  const neg = t.startsWith('(') && t.endsWith(')')
  const num = Number(t.replace(/[(),]/g, ''))
  if (!Number.isFinite(num)) return null
  return neg ? -num : num
}

function parseFarside(html: string): { date: string; totalUsdM: number } | null {
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
  let best: { date: Date; dateStr: string; totalUsdM: number } | null = null
  for (const m of html.matchAll(rowRe)) {
    const row = m[1]
    const dateMatch = row.match(/(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{4})/)
    if (!dateMatch) continue
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      c[1].replace(/<[^>]+>/g, '').trim(),
    )
    if (cells.length < 3) continue
    const nums = cells.slice(1).map(parseFarsideNumber).filter((n): n is number => n !== null)
    if (nums.length < 2) continue
    const total = nums[nums.length - 1]
    const date = new Date(Number(dateMatch[3]), MONTHS.indexOf(dateMatch[2]), Number(dateMatch[1]))
    if (!best || date > best.date) {
      best = { date, dateStr: `${dateMatch[1]} ${dateMatch[2]} ${dateMatch[3]}`, totalUsdM: total }
    }
  }
  return best ? { date: best.dateStr, totalUsdM: best.totalUsdM } : null
}

async function fetchEtfFlow(data: MarketData): Promise<void> {
  try {
    const html = await fetchText('https://farside.co.uk/btc/')
    const parsed = parseFarside(html)
    if (parsed) {
      data.etfFlowUsdM = parsed.totalUsdM
      data.etfDate = parsed.date
    } else {
      throw new Error('no dated row found in Farside table')
    }
  } catch (err) {
    console.warn('[crypto-glance] Farside ETF flow failed:', err)
    data.failedSources.push('etf-flow')
  }
}

async function fetchCMC(data: MarketData): Promise<void> {
  data.cmcConfigured = isCMCConfigured()
  if (!data.cmcConfigured) {
    // No key injected at build time: the CMC screen says so honestly
    // instead of failing. Key setup is documented in src/cmc-source.ts.
    console.log('[crypto-glance] CMC key not configured (set VITE_CMC_API_KEY at build time)')
    return
  }
  try {
    const overview = await fetchCMCOverview(EXCLUDED_SYMBOLS)
    data.cmcTotalMcapUsd = overview.totalMarketCapUsd
    data.cmcBtcDominance = overview.btcDominance
    data.cmcGainers = overview.gainers
    console.log('[crypto-glance] cmc overview via CoinMarketCap')
  } catch (err) {
    console.warn('[crypto-glance] CoinMarketCap failed:', err)
    data.failedSources.push('cmc')
  }
}

async function fetchHedera(data: MarketData): Promise<void> {
  try {
    const state = await fetchHederaAgentState()
    data.hederaHbar = state.hbar
    data.hederaSauce = state.sauce
    data.hederaAvailable = true
    // Short tx id via shortTxId(): the mirror node returns the dash form
    // ("0.0.11607222-1796322561-846263613"), not the SDK @ form.
    data.hederaLastTx = shortTxId(state.lastTxId)
    console.log('[crypto-glance] hedera agent state via mirror node')
  } catch (err) {
    console.warn('[crypto-glance] Hedera agent state failed:', err)
    data.hederaAvailable = false
    data.failedSources.push('hedera-agent')
  }
  // Last decision is best-effort: ledger.json is only present when it was
  // copied to public/ at build time; absence is not a failure.
  const decision = await fetchLedgerDecision()
  data.hederaLastDecision = decision ? decision.decision : null
}

async function fetchDexPulse(data: MarketData): Promise<void> {
  data.dexConfigured = isDexPulseConfigured()
  if (isDexPulseFixture()) {
    // Explicit opt-in demo mode (VITE_DEX_PULSE_FIXTURE=1): labelled
    // SAMPLE data so the screen layout can be shown without a key.
    // Never ship a build with the fixture on.
    data.dexPools = sampleDexPools()
    data.dexSample = true
    console.log('[crypto-glance] dex pulse via SAMPLE fixture (not live data)')
    return
  }
  if (!data.dexConfigured) {
    // No key injected at build time: the DEX screen says so honestly
    // instead of failing. Key setup is documented in
    // src/dex-pulse-source.ts.
    console.log('[crypto-glance] CoinGecko key not configured (set VITE_COINGECKO_API_KEY at build time)')
    return
  }
  try {
    data.dexPools = await fetchDexPulseFromEnv()
    data.dexSample = false
    console.log('[crypto-glance] dex pulse via CoinGecko onchain')
  } catch (err) {
    console.warn('[crypto-glance] CoinGecko DEX pulse failed:', err)
    data.failedSources.push('dex-pulse')
  }
}

async function refreshAll(): Promise<MarketData> {
  const data: MarketData = { ...EMPTY_DATA, movers: [], cmcGainers: [], dexPools: [], failedSources: [] }
  await Promise.all([fetchPrices(data), fetchFearGreed(data), fetchMovers(data), fetchEtfFlow(data), fetchCMC(data), fetchHedera(data), fetchDexPulse(data)])
  data.updatedAt = new Date()
  return data
}

// ---------------------------------------------------------------- formatting

function fmtPrice(v: number | null): string {
  if (v === null) return '--'
  return '$' + Math.round(v).toLocaleString('en-US')
}

function fmtChange(v: number | null): string {
  if (v === null) return '--'
  const sign = v >= 0 ? '+' : ''
  return `${sign}${v.toFixed(1)}%`
}

function fmtFlow(v: number | null): string {
  if (v === null) return '--'
  const sign = v > 0 ? '+' : v < 0 ? '-' : ''
  return `${sign}$${Math.abs(Math.round(v))}M`
}

function fmtMcap(v: number | null): string {
  if (v === null) return '--'
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`
  return `$${Math.round(v).toLocaleString('en-US')}`
}

function fmtDominance(v: number | null): string {
  if (v === null) return '--'
  return `${v.toFixed(1)}%`
}

function fmtTime(d: Date | null): string {
  if (!d) return '--:--'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

// ---------------------------------------------------------------- screens

const SCREEN_COUNT = 7

function renderScreen(index: number, data: MarketData): string {
  const updated = fmtTime(data.updatedAt)
  switch (index) {
    case 0:
      return [
        `BTC  ${fmtPrice(data.btcPrice)}  ${fmtChange(data.btcChange24h)}`,
        `ETH  ${fmtPrice(data.ethPrice)}  ${fmtChange(data.ethChange24h)}`,
        '',
        'Prices - 24h change',
        `Updated ${updated}  1/7`,
        'Tap: next screen',
      ].join('\n')
    case 1: {
      const label = data.fearGreedLabel ? data.fearGreedLabel.toUpperCase() : 'UNAVAILABLE'
      const value = data.fearGreed !== null ? `${data.fearGreed} / 100` : '-- / 100'
      return [
        'FEAR & GREED',
        value,
        label,
        '',
        `Updated ${updated}  2/7`,
        'Tap: next screen',
      ].join('\n')
    }
    case 2: {
      const flow = fmtFlow(data.etfFlowUsdM)
      const direction =
        data.etfFlowUsdM === null ? '' : data.etfFlowUsdM > 0 ? 'Inflow day' : data.etfFlowUsdM < 0 ? 'Outflow day' : 'Flat day'
      const dateLine = data.etfDate ? `US BTC ETF - ${data.etfDate}` : 'US BTC ETF - no date'
      return [
        'BTC ETF NET FLOW',
        flow,
        direction,
        dateLine,
        `Updated ${updated}  3/7`,
        'Tap: next screen',
      ].join('\n')
    }
    case 3: {
      const lines = ['TOP MOVERS - 24h']
      if (data.movers.length === 0) {
        lines.push('Unavailable')
      } else {
        for (const m of data.movers) {
          lines.push(`${m.symbol}  ${fmtChange(m.change24h)}`)
        }
      }
      lines.push('')
      lines.push(`Updated ${updated}  4/7`)
      lines.push('Tap: next screen')
      return lines.join('\n')
    }
    case 4: {
      // CoinMarketCap screen (NEW for Build with CMC, Dec 2026).
      if (!data.cmcConfigured) {
        return [
          'CMC MARKET',
          'Key not configured',
          'Set VITE_CMC_API_KEY',
          'at build time',
          `Updated ${updated}  5/7`,
          'Tap: next screen',
        ].join('\n')
      }
      const lines = ['CMC MARKET']
      lines.push(`MCAP ${fmtMcap(data.cmcTotalMcapUsd)} - BTC ${fmtDominance(data.cmcBtcDominance)}`)
      if (data.cmcGainers.length === 0) {
        lines.push('Gainers unavailable')
      } else {
        for (const m of data.cmcGainers) {
          lines.push(`${m.symbol}  ${fmtChange(m.change24h)}`)
        }
      }
      lines.push(`Updated ${updated}  5/7`)
      lines.push('Tap: next screen')
      return lines.join('\n')
    }
    case 6: {
      // Solana DEX Pulse screen (NEW for Long Tail, Dec 2026). The exact
      // screen text lives in dex-pulse-source.ts (pure, unit-tested).
      if (!data.dexConfigured && !data.dexSample) {
        return renderDexPulseNotConfigured(updated)
      }
      return renderDexPulseScreen(data.dexPools, data.dexSample, updated)
    }
    default: {
      // Hedera agent screen (NEW for ETHGlobal Agentic Markets, Dec 2026).
      if (!data.hederaAvailable) {
        return [
          'HEDERA AGENT',
          'Unavailable',
          'Mirror node unreachable',
          '',
          `Updated ${updated}  6/7`,
          'Tap: next screen',
        ].join('\n')
      }
      const hbar = data.hederaHbar !== null ? `${data.hederaHbar.toFixed(1)} HBAR` : '-- HBAR'
      const sauce = data.hederaSauce !== null ? `${data.hederaSauce.toFixed(1)} SAUCE` : '-- SAUCE'
      const decision = data.hederaLastDecision ?? '--'
      const tx = data.hederaLastTx ?? '--'
      return [
        'HEDERA AGENT',
        hbar,
        sauce,
        `Last: ${decision}  Tx ${tx}`,
        `Updated ${updated}  6/7`,
        'Tap: next screen',
      ].join('\n')
    }
  }
}

// ---------------------------------------------------------------- app boot

const bridge = await waitForEvenAppBridge()

let screen = 0
let data: MarketData = { ...EMPTY_DATA, movers: [], failedSources: [] }

const mainText = new TextContainerProperty({
  xPosition: 0,
  yPosition: 0,
  width: 576,
  height: 288,
  borderWidth: 0,
  borderColor: 5,
  paddingLength: 4,
  containerID: 1,
  containerName: 'main',
  content: 'CRYPTO GLANCE\n\nLoading live data...',
  isEventCapture: 1,
})

const result = await bridge.createStartUpPageContainer(
  new CreateStartUpPageContainer({
    containerTotalNum: 1,
    textObject: [mainText],
  }),
)

if (result !== 0) {
  console.error('[crypto-glance] createStartUpPageContainer failed:', result)
}

async function updateDisplay(): Promise<void> {
  const content = renderScreen(screen, data)
  await bridge.textContainerUpgrade(
    new TextContainerUpgrade({
      containerID: 1,
      containerName: 'main',
      content,
    }),
  )
}

async function refreshAndRender(): Promise<void> {
  data = await refreshAll()
  console.log(
    `[crypto-glance] refreshed at ${fmtTime(data.updatedAt)}` +
      (data.failedSources.length > 0 ? ` (failed: ${data.failedSources.join(', ')})` : ' (all sources ok)'),
  )
  await updateDisplay()
}

// First load, then refresh every 2 minutes.
await refreshAndRender()
console.log('[crypto-glance] ready')
setInterval(() => {
  void refreshAndRender()
}, 120_000)

// Tap = next screen, double-tap = exit (system confirmation dialog, mode 1).
// NOTE: on this SDK/simulator a temple tap arrives as a sysEvent carrying
// only eventSource (1 = right temple, 3 = left temple) with NO eventType —
// the SDK normalizes CLICK_EVENT (0) to undefined, same as for textEvent.
// A double-tap arrives as a sysEvent with eventType 3 (DOUBLE_CLICK_EVENT).
// Real hardware may ALSO deliver a textEvent for the same tap, so the
// handler is debounced to avoid advancing two screens per tap.
let lastTapAt = 0
function handleTap(eventType: OsEventTypeList | undefined): void {
  // Double-clicks are never debounced: the simulator delivers a plain
  // click event for the first tap of a double-tap, and swallowing the
  // double-click that follows would break the exit gesture.
  if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    // Mode 1 shows the system exit-confirmation dialog — required on
    // the root page; silent exit (mode 0) is rejected in QA.
    bridge.shutDownPageContainer(1)
    return
  }
  const now = Date.now()
  if (now - lastTapAt < 300) return
  lastTapAt = now
  switch (eventType) {
    case OsEventTypeList.CLICK_EVENT:
    case undefined: // SDK normalizes 0 to undefined in some cases
      screen = (screen + 1) % SCREEN_COUNT
      void updateDisplay()
      break
    default:
      break
  }
}

bridge.onEvenHubEvent((event) => {
  const textEvent = event.textEvent
  if (textEvent && textEvent.containerID === 1) {
    handleTap(textEvent.eventType)
    return
  }
  const sysEvent = event.sysEvent
  if (
    sysEvent &&
    (sysEvent.eventSource === EventSourceType.TOUCH_EVENT_FROM_GLASSES_R ||
      sysEvent.eventSource === EventSourceType.TOUCH_EVENT_FROM_GLASSES_L)
  ) {
    handleTap(sysEvent.eventType)
  }
})
