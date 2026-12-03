/**
 * Hedera agent state for the glasses — read-only mirror-node reads.
 *
 * ETHGlobal Agentic Markets, Dec 2026. NEW code, written during the event
 * (screen 6, "HEDERA AGENT"). No keys, no accounts, no orders: only the
 * public testnet mirror node. If the mirror node is unreachable, the
 * caller shows "Unavailable" — never invented data.
 *
 * Host `https://testnet.mirrornode.hedera.com` MUST be added to the network
 * whitelist in app.json or the glasses runtime blocks the fetch.
 *
 * The agent operator is 0.0.11607222 (testnet, 1,000 HBAR at build start).
 * Last decision comes from the committed agent/ledger.json when it is
 * deployed alongside the app (copy it to public/ at build time); if the
 * file is absent, the decision line shows "--".
 */
export interface HederaAgentState {
  accountId: string
  /** HBAR balance (8 decimals). Null when the account read failed. */
  hbar: number | null
  /** SAUCE balance (6 decimals). Null when the token read failed. */
  sauce: number | null
  lastTxId: string | null // e.g. "0.0.11607222@1764780000.123456789"
  lastTxName: string | null // e.g. "CONTRACTCALL"
  lastTxResult: string | null // e.g. "SUCCESS"
  lastTxAt: string | null // consensus timestamp, seconds since epoch
  updatedAt: Date | null
}

export interface LedgerDecision {
  decision: string // BUY | SELL | HOLD
  timestamp: string // ISO
  txId: string | null
}

/**
 * Short tx id for the 576px screen: "0.0.11607222@1796322561.846263613"
 * -> "@1796322561". The mirror-node REST API returns the DASH form
 * ("0.0.11607222-1796322561-846263613") — NOT the @ form the SDK prints —
 * so both forms are handled; a plain `slice(indexOf('@'))` on the dash
 * form returns just the last character (found in the Day-2 simulator
 * check: screen 6 showed "Tx 3").
 */
export function shortTxId(txId: string | null): string | null {
  if (!txId) return null
  const at = txId.indexOf('@')
  if (at >= 0) {
    const dot = txId.indexOf('.', at)
    return dot >= 0 ? txId.slice(at, dot) : txId.slice(at)
  }
  const parts = txId.split('-')
  return parts.length >= 2 ? `@${parts[1]}` : txId
}

const MIRROR_BASE = 'https://testnet.mirrornode.hedera.com/api/v1'
const OPERATOR_ID = '0.0.11607222'
const SAUCE_ID = '0.0.1183558'
const FETCH_TIMEOUT_MS = 12000

async function fetchJson<T>(url: string): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

interface MirrorAccountResponse {
  balance?: { balance?: number }
}

interface MirrorTokensResponse {
  tokens?: { token_id?: string; balance?: number }[]
}

interface MirrorTransactionsResponse {
  transactions?: {
    transaction_id?: string
    name?: string
    result?: string
    consensus_timestamp?: string
  }[]
}

/**
 * Agent account balances + most recent transaction from the mirror node.
 * Throws on any failure — the caller falls back to "Unavailable".
 */
export async function fetchHederaAgentState(): Promise<HederaAgentState> {
  const [account, tokens, txs] = await Promise.all([
    fetchJson<MirrorAccountResponse>(`${MIRROR_BASE}/accounts/${OPERATOR_ID}`),
    fetchJson<MirrorTokensResponse>(`${MIRROR_BASE}/accounts/${OPERATOR_ID}/tokens?limit=100`),
    fetchJson<MirrorTransactionsResponse>(
      `${MIRROR_BASE}/transactions?account.id=${OPERATOR_ID}&limit=1&order=desc`,
    ),
  ])
  const hbar =
    typeof account.balance?.balance === 'number' ? account.balance.balance / 1e8 : null
  const sauceRow = (tokens.tokens ?? []).find((t) => t.token_id === SAUCE_ID)
  const sauce =
    typeof sauceRow?.balance === 'number' ? sauceRow.balance / 1e6 : null
  const last = txs.transactions?.[0]
  return {
    accountId: OPERATOR_ID,
    hbar,
    sauce,
    lastTxId: typeof last?.transaction_id === 'string' ? last.transaction_id : null,
    lastTxName: typeof last?.name === 'string' ? last.name : null,
    lastTxResult: typeof last?.result === 'string' ? last.result : null,
    lastTxAt:
      typeof last?.consensus_timestamp === 'string'
        ? last.consensus_timestamp.split('.')[0]
        : null,
    updatedAt: new Date(),
  }
}

/**
 * Last decision from the agent's committed ledger.json, when deployed.
 * Returns null on any failure (file absent, bad JSON, no entries) — the
 * caller then shows "--" instead of a decision.
 */
export async function fetchLedgerDecision(): Promise<LedgerDecision | null> {
  try {
    const json = await fetchJson<{ entries?: { decision?: string; timestamp?: string; txId?: string | null }[] }>(
      'ledger.json',
    )
    const entries = json.entries ?? []
    const last = entries[entries.length - 1]
    if (!last || typeof last.decision !== 'string') return null
    return {
      decision: last.decision,
      timestamp: typeof last.timestamp === 'string' ? last.timestamp : '',
      txId: typeof last.txId === 'string' ? last.txId : null,
    }
  } catch {
    return null
  }
}
