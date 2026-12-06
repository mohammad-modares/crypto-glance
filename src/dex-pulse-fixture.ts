/**
 * SAMPLE DATA — NOT LIVE. Fixture for the Solana DEX Pulse screen.
 *
 * Used ONLY by the unit tests and by the explicit opt-in dev flag
 * VITE_DEX_PULSE_FIXTURE=1 (demo the screen layout without a key).
 * The numbers below are invented for layout testing — they are NOT
 * real CoinGecko data and the screen labels them "SAMPLE DATA".
 * Shape mirrors CoinGecko's documented trending-pools response
 * (coingecko.com/en/api/dex, "Discover Trending Pools" example).
 */
import type { DexPool } from './dex-pulse-source.js'
import { parseTrendingPools } from './dex-pulse-source.js'

export const DEX_PULSE_FIXTURE_RESPONSE = {
  data: [
    {
      id: 'solana_8s8L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
      type: 'pool',
      attributes: {
        base_token_price_usd: '0.00001234',
        address: '8s8L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
        name: 'BONK / SOL',
        pool_created_at: '2023-01-05T10:00:00Z',
        fdv_usd: '1234000000',
        market_cap_usd: '950000000',
        price_change_percentage: { m5: '0.4', h1: '2.1', h6: '5.3', h24: '12.4' },
        transactions: { h24: { buys: 15230, sells: 12040, buyers: 8100, sellers: 6900 } },
        volume_usd: { m5: '12345.67', h1: '1234567.89', h6: '9876543.21', h24: '45678901.23' },
        reserve_in_usd: '12345678.90',
      },
      relationships: {
        base_token: { data: { id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB', type: 'token' } },
        dex: { data: { id: 'raydium', type: 'dex' } },
      },
    },
    {
      id: 'solana_7x7L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
      type: 'pool',
      attributes: {
        base_token_price_usd: '0.4567',
        address: '7x7L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
        name: 'WIF / SOL',
        pool_created_at: '2023-11-20T10:00:00Z',
        fdv_usd: '456700000',
        market_cap_usd: '450000000',
        price_change_percentage: { m5: '-0.2', h1: '0.8', h6: '-1.5', h24: '-4.2' },
        transactions: { h24: { buys: 9800, sells: 11200, buyers: 5200, sellers: 6100 } },
        volume_usd: { m5: '9876.54', h1: '987654.32', h6: '6543210.98', h24: '23456789.01' },
        reserve_in_usd: '8765432.10',
      },
      relationships: {
        base_token: { data: { id: 'solana_EKpQGSJtjMFqKZ9KQfmz2DQd2BfK2L9c2dQ2vN1m5w6', type: 'token' } },
        dex: { data: { id: 'orca', type: 'dex' } },
      },
    },
    {
      id: 'solana_6x6L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
      type: 'pool',
      attributes: {
        base_token_price_usd: '0.00098765',
        address: '6x6L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
        name: 'POPCAT / SOL',
        pool_created_at: '2023-12-15T10:00:00Z',
        fdv_usd: '987650000',
        market_cap_usd: '900000000',
        price_change_percentage: { m5: '1.1', h1: '3.4', h6: '8.9', h24: '27.8' },
        transactions: { h24: { buys: 22100, sells: 15400, buyers: 12300, sellers: 9800 } },
        volume_usd: { m5: '5432.10', h1: '543210.98', h6: '4321098.76', h24: '12345678.90' },
        reserve_in_usd: '5432109.87',
      },
      relationships: {
        base_token: { data: { id: 'solana_7GCihgDB8FE4P2G9b8T8Q1z2v3x4y5z6a7b8c9d0e1f2', type: 'token' } },
        dex: { data: { id: 'meteora', type: 'dex' } },
      },
    },
    // Stablecoin-base pool: the parser must drop it (not the long tail).
    {
      id: 'solana_5x5L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
      type: 'pool',
      attributes: {
        base_token_price_usd: '1.0001',
        address: '5x5L2Gg5qk8D2d9m4Q7w1Zx3v5y7h9j2k4m6n8p1q3r5t7v9x',
        name: 'USDC / SOL',
        pool_created_at: '2023-01-01T10:00:00Z',
        fdv_usd: '999999999',
        market_cap_usd: null,
        price_change_percentage: { m5: '0', h1: '0', h6: '0', h24: '0.01' },
        transactions: { h24: { buys: 99999, sells: 99999, buyers: 1000, sellers: 1000 } },
        volume_usd: { m5: '999999.99', h1: '9999999.99', h6: '99999999.99', h24: '999999999.99' },
        reserve_in_usd: '99999999.99',
      },
      relationships: {
        base_token: { data: { id: 'solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', type: 'token' } },
        dex: { data: { id: 'raydium', type: 'dex' } },
      },
    },
  ],
  included: [
    {
      id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB',
      type: 'token',
      attributes: { address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB', name: 'Bonk', symbol: 'BONK' },
    },
    {
      id: 'solana_EKpQGSJtjMFqKZ9KQfmz2DQd2BfK2L9c2dQ2vN1m5w6',
      type: 'token',
      attributes: { address: 'EKpQGSJtjMFqKZ9KQfmz2DQd2BfK2L9c2dQ2vN1m5w6', name: 'dogwifhat', symbol: 'WIF' },
    },
    {
      id: 'solana_7GCihgDB8FE4P2G9b8T8Q1z2v3x4y5z6a7b8c9d0e1f2',
      type: 'token',
      attributes: { address: '7GCihgDB8FE4P2G9b8T8Q1z2v3x4y5z6a7b8c9d0e1f2', name: 'Popcat', symbol: 'POPCAT' },
    },
    {
      id: 'solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      type: 'token',
      attributes: { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', name: 'USD Coin', symbol: 'USDC' },
    },
  ],
}

/** The fixture parsed the same way live data is — 3 pools, USDC dropped. */
export function sampleDexPools(): DexPool[] {
  return parseTrendingPools(DEX_PULSE_FIXTURE_RESPONSE)
}
