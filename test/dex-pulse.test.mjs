/**
 * Unit + integration tests for the Solana DEX Pulse feature (Long Tail).
 *
 * Run: npm test   (compiles src/dex-pulse-source.ts + fixture with the
 * repo's own tsc into a temp dir, then runs node:test against it.)
 *
 * No real API key is needed: the live tests only assert the endpoint's
 * no-key behaviour (401), and the parsing/fetch tests run against the
 * documented CoinGecko response shape and a local test double.
 * If VITE_COINGECKO_API_KEY is set in the environment, one extra test
 * makes a real authenticated call and asserts real Solana pools come
 * back — that test is skipped otherwise.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import http from 'node:http'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = mkdtempSync(join(tmpdir(), 'dex-pulse-test-'))
// On Windows the tsc shim is tsc.cmd; the extensionless path that works on
// Linux/macOS fails there with ENOENT (spawnSync cannot execute it).
const tscBin = join(
  repoRoot, 'node_modules', '.bin',
  process.platform === 'win32' ? 'tsc.cmd' : 'tsc',
)
execFileSync(
  tscBin,
  [
    '--ignoreConfig',
    'src/dex-pulse-source.ts',
    'src/dex-pulse-fixture.ts',
    '--outDir', outDir,
    '--module', 'nodenext',
    '--target', 'es2022',
    '--moduleResolution', 'nodenext',
    '--skipLibCheck',
  ],
  // On Windows a .cmd shim cannot be spawned directly (EINVAL); it must
  // run through cmd.exe, which is what shell: true does.
  { cwd: repoRoot, stdio: 'pipe', shell: process.platform === 'win32' },
)
// Dynamic import needs a file:// URL: a bare C:\... path throws
// ERR_UNSUPPORTED_ESM_URL_SCHEME on Windows.
const src = await import(pathToFileURL(join(outDir, 'dex-pulse-source.js')).href)
const fixtureMod = await import(pathToFileURL(join(outDir, 'dex-pulse-fixture.js')).href)
const { parseTrendingPools, formatDexPrice, formatDexVolume, formatDexChange, apiKeyHeaderForBase, fetchDexPulse, renderDexPulseScreen, renderDexPulseNotConfigured } = src
const { DEX_PULSE_FIXTURE_RESPONSE, sampleDexPools } = fixtureMod

// Payload in CoinGecko's documented trending-pools shape, with the
// numbers from their own docs example (TORCH/WETH pool: h24 +5.459%,
// 24h volume 3,480,534.4520224) — adapted to a Solana pool id so the
// parser path is the same one the app uses.
const DOCS_SHAPE = {
  data: [
    {
      id: 'solana_9x9L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
      type: 'pool',
      attributes: {
        base_token_price_usd: '0.0144407423927217',
        name: 'TORCH / SOL 0.3%',
        pool_created_at: '2026-10-10T18:21:48Z',
        fdv_usd: '14012896.1767034',
        market_cap_usd: '14425586.78',
        price_change_percentage: { m5: '1.136', h1: '1.833', h6: '-16.68', h24: '5.459' },
        transactions: { h24: { buys: 2966, sells: 3847, buyers: 1625, sellers: 2399 } },
        volume_usd: { m5: '9832.1839191704', h1: '16798158.0138526', h6: '164054610.850188', h24: '3480534.4520224' },
        reserve_in_usd: '163988541.3812',
      },
      relationships: {
        base_token: { data: { id: 'solana_TORCHtoken111111111111111111111111111', type: 'token' } },
        dex: { data: { id: 'raydium', type: 'dex' } },
      },
    },
  ],
  included: [
    {
      id: 'solana_TORCHtoken111111111111111111111111111',
      type: 'token',
      attributes: { address: 'TORCHtoken111111111111111111111111111', name: 'Torch', symbol: 'TORCH' },
    },
  ],
}

test('parses the documented CoinGecko trending-pools shape', () => {
  const pools = parseTrendingPools(DOCS_SHAPE)
  assert.equal(pools.length, 1)
  assert.equal(pools[0].symbol, 'TORCH')
  assert.equal(pools[0].priceUsd, 0.0144407423927217)
  assert.equal(pools[0].change24h, 5.459)
  assert.equal(pools[0].volume24hUsd, 3480534.4520224)
  assert.equal(pools[0].dexId, 'raydium')
  assert.equal(pools[0].poolName, 'TORCH / SOL 0.3%')
})

test('fixture parses to 3 pools, sorted by 24h volume, USDC dropped', () => {
  const pools = sampleDexPools()
  assert.deepEqual(pools.map((p) => p.symbol), ['BONK', 'WIF', 'POPCAT'])
  assert.equal(pools[0].volume24hUsd, 45678901.23)
  assert.equal(pools[0].change24h, 12.4)
  assert.equal(pools[1].change24h, -4.2)
  assert.equal(pools[2].change24h, 27.8)
  // USDC pool had the highest volume in the fixture but must be excluded.
  assert.ok(!pools.some((p) => p.symbol === 'USDC'))
})

test('symbol falls back to the pool name when included[] is missing', () => {
  const pools = parseTrendingPools({
    data: [{
      id: 'solana_x', type: 'pool',
      attributes: { base_token_price_usd: '1.23', name: 'FOO / SOL', price_change_percentage: { h24: '9.9' }, volume_usd: { h24: '1000' } },
      relationships: { base_token: { data: { id: 'solana_unknown', type: 'token' } }, dex: { data: { id: 'orca', type: 'dex' } } },
    }],
    included: [],
  })
  assert.equal(pools.length, 1)
  assert.equal(pools[0].symbol, 'FOO')
})

test('parser drops unusable rows and handles malformed input', () => {
  assert.deepEqual(parseTrendingPools(null), [])
  assert.deepEqual(parseTrendingPools({}), [])
  assert.deepEqual(parseTrendingPools({ data: 'nope' }), [])
  // No price and no 24h change → dropped.
  assert.deepEqual(parseTrendingPools({
    data: [{ attributes: { name: 'GHOST / SOL', volume_usd: { h24: '5' } }, relationships: {} }],
    included: [],
  }), [])
})

test('price + volume formatting is glanceable', () => {
  assert.equal(formatDexPrice(3653.1249), '$3,653.12')
  assert.equal(formatDexPrice(0.4567), '$0.4567')
  assert.equal(formatDexPrice(0.00001234), '$0.0000123')
  assert.equal(formatDexPrice(null), '--')
  assert.equal(formatDexVolume(536545444.904535), '$536.5M')
  assert.equal(formatDexVolume(1234567890), '$1.23B')
  assert.equal(formatDexVolume(45678), '$45.7K')
  assert.equal(formatDexVolume(null), '--')
})

test('API key header depends on the host', () => {
  assert.equal(apiKeyHeaderForBase('https://pro-api.coingecko.com'), 'x-cg-pro-api-key')
  assert.equal(apiKeyHeaderForBase('https://api.coingecko.com'), 'x-cg-demo-api-key')
})

test('screen 7 renders the exact glanceable text (fixture = SAMPLE)', () => {
  const screen = renderDexPulseScreen(sampleDexPools(), true, '12:00')
  assert.equal(screen, [
    'SOLANA DEX PULSE',
    'BONK  $0.0000123  +12.4%',
    'WIF  $0.4567  -4.2%',
    'POPCAT  $0.000988  +27.8%',
    'SAMPLE DATA - demo only',
    'Updated 12:00  7/7',
    'Tap: back to start',
  ].join('\n'))
})

test('screen 7 with live data carries the CoinGecko attribution', () => {
  const screen = renderDexPulseScreen(sampleDexPools(), false, '12:00')
  assert.ok(screen.includes('Data: CoinGecko'))
  assert.ok(!screen.includes('SAMPLE'))
})

test('screen 7 without a key says so honestly', () => {
  assert.equal(renderDexPulseNotConfigured('12:00'), [
    'SOLANA DEX PULSE',
    'Key not configured',
    'Set VITE_COINGECKO_API_KEY',
    'at build time',
    'Updated 12:00  7/7',
    'Tap: back to start',
  ].join('\n'))
})

test('24h change formatting', () => {
  assert.equal(formatDexChange(12.44), '+12.4%')
  assert.equal(formatDexChange(-4.24), '-4.2%')
  assert.equal(formatDexChange(null), '--')
})

test('fetchDexPulse calls the onchain endpoint with the key header (local double)', async () => {
  let seenPath = ''
  let seenHeader = ''
  const server = http.createServer((req, res) => {
    seenPath = req.url ?? ''
    // Local double is not the Pro host, so the demo-api-key header applies.
    seenHeader = req.headers['x-cg-demo-api-key'] ?? ''
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(DEX_PULSE_FIXTURE_RESPONSE))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    const pools = await fetchDexPulse({
      base: `http://127.0.0.1:${port}`,
      apiKey: 'test-key-123',
    })
    assert.ok(seenPath.startsWith('/api/v3/onchain/networks/solana/trending_pools'))
    assert.ok(seenPath.includes('include=base_token'))
    assert.equal(seenHeader, 'test-key-123')
    assert.deepEqual(pools.map((p) => p.symbol), ['BONK', 'WIF', 'POPCAT'])
  } finally {
    server.close()
  }
})

test('live endpoint requires a key (no-key call answers 401)', async (t) => {
  let res
  try {
    res = await fetch('https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools?include=base_token,dex&page=1', { signal: AbortSignal.timeout(20000) })
  } catch (err) {
    t.skip(`network unreachable from this VM (${err instanceof Error ? err.message : err})`)
    return
  }
  assert.equal(res.status, 401)
  const body = await res.json()
  assert.match(body.status.error_message, /without API key/i)
})

test('live authenticated call returns real Solana pools (only with a key)', async (t) => {
  const key = process.env.VITE_COINGECKO_API_KEY
  if (!key) {
    t.skip('no VITE_COINGECKO_API_KEY in env — set it to verify the live call')
    return
  }
  const pools = await fetchDexPulse({ base: 'https://pro-api.coingecko.com', apiKey: key })
  assert.ok(pools.length > 0, 'expected at least one trending Solana pool')
  assert.ok(pools.every((p) => typeof p.symbol === 'string' && p.symbol.length > 0))
})
