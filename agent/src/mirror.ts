/**
 * Hedera DeFi Agent — mirror-node reads (read-only, no key needed).
 *
 * All reads go to the public testnet mirror node REST API. A small retry
 * is built in: the mirror-node contract-call endpoint dropped connections
 * during the Day-1 verification, and reads must not fail a run on a
 * single transient error.
 */
import { MIRROR_BASE } from "./config.js";

const FETCH_TIMEOUT_MS = 12_000;
const MAX_ATTEMPTS = 3;

async function fetchJson<T>(url: string): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`mirror node HTTP ${res.status} for ${url}`);
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 1000 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export interface MirrorAccountInfo {
  /** Real EVM address of the account — use this as the swap `to` address. */
  evmAddress: string;
  /** HBAR balance in tinybars (1 HBAR = 10^8 tinybars). */
  balanceTinybars: number;
  maxAutomaticTokenAssociations: number;
}

interface MirrorAccountResponse {
  evm_address?: string;
  balance?: { balance?: number };
  max_automatic_token_associations?: number;
}

export async function getAccount(accountId: string): Promise<MirrorAccountInfo> {
  const json = await fetchJson<MirrorAccountResponse>(`${MIRROR_BASE}/accounts/${accountId}`);
  if (typeof json.evm_address !== "string" || !json.evm_address) {
    throw new Error(`mirror node returned no evm_address for ${accountId}`);
  }
  return {
    evmAddress: json.evm_address,
    balanceTinybars: json.balance?.balance ?? 0,
    maxAutomaticTokenAssociations: json.max_automatic_token_associations ?? 0,
  };
}

interface MirrorTokensResponse {
  tokens?: { token_id?: string; balance?: number }[];
}

/** Token balances in each token's base units (SAUCE/USDC: 6 decimals). */
export async function getTokenBalances(accountId: string): Promise<Map<string, number>> {
  const json = await fetchJson<MirrorTokensResponse>(
    `${MIRROR_BASE}/accounts/${accountId}/tokens?limit=100`,
  );
  const out = new Map<string, number>();
  for (const t of json.tokens ?? []) {
    if (typeof t.token_id === "string" && typeof t.balance === "number") {
      out.set(t.token_id, t.balance);
    }
  }
  return out;
}

export interface MirrorTransaction {
  transactionId: string;
  name: string;
  result: string;
  consensusTimestamp: string;
}

interface MirrorTransactionsResponse {
  transactions?: {
    transaction_id?: string;
    name?: string;
    result?: string;
    consensus_timestamp?: string;
  }[];
}

/** Most recent transactions for the account, newest first. */
export async function getLastTransactions(
  accountId: string,
  limit = 5,
): Promise<MirrorTransaction[]> {
  const json = await fetchJson<MirrorTransactionsResponse>(
    `${MIRROR_BASE}/transactions?account.id=${accountId}&limit=${limit}&order=desc`,
  );
  return (json.transactions ?? [])
    .filter(
      (t): t is Required<typeof t> =>
        typeof t.transaction_id === "string" &&
        typeof t.name === "string" &&
        typeof t.result === "string" &&
        typeof t.consensus_timestamp === "string",
    )
    .map((t) => ({
      transactionId: t.transaction_id,
      name: t.name,
      result: t.result,
      consensusTimestamp: t.consensus_timestamp,
    }));
}
