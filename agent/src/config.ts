/**
 * Hedera DeFi Agent — configuration.
 *
 * ETHGlobal Agentic Markets, Dec 2026. NEW code, written during the event
 * (see README.md "ETHGlobal Agentic Markets" section for the old/new split).
 *
 * All contract/token IDs below were verified read-only against the Hedera
 * testnet mirror node on 3 Dec 2026 (day1-readiness-20261203.md):
 *  - WHBAR is 0.0.15058 — 0.0.15057 does NOT exist on testnet (HTTP 404).
 *  - There is NO WHBAR/USDC pool on SaucerSwap V1 testnet, so the demo
 *    pair is HBAR <-> SAUCE only. USDC (0.0.429274) still exists as a
 *    token and is associated as preflight, but no USDC leg is planned.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const NETWORK = "testnet";
export const MIRROR_BASE = "https://testnet.mirrornode.hedera.com/api/v1";
export const HASHSCAN_TX = "https://hashscan.io/testnet/transaction";

/** Agent operator account (testnet). Funded with 1,000 HBAR, verified 3 Dec. */
export const OPERATOR_ID = "0.0.11607222";

/** SaucerSwap V1 (testnet). */
export const ROUTER_ID = "0.0.19264";
export const FACTORY_ID = "0.0.9959";
export const WHBAR_ID = "0.0.15058";
export const SAUCE_ID = "0.0.1183558";
export const XSAUCE_ID = "0.0.1418651";
export const USDC_ID = "0.0.429274";

export const HBAR_DECIMALS = 8;
export const WHBAR_DECIMALS = 8;
export const SAUCE_DECIMALS = 6;
export const USDC_DECIMALS = 6;

/** Strategy + safety guards (hard-coded, explainable to judges). */
export const GUARDS = {
  /** Max HBAR spent in a single trade. */
  maxHbarPerTrade: 10,
  /** HBAR floor the agent never spends below (fee reserve). */
  minHbarFloor: 20,
  /** Max executed trades per UTC day. */
  maxTradesPerDay: 2,
  /** Slippage tolerance, basis points (100 = 1%). */
  slippageBps: 100,
  /** Swap deadline, seconds from now (5 min). */
  deadlineSeconds: 300,
  /** BUY when SAUCE is >=3% cheaper than the last recorded price. */
  buyDipPct: 3,
  /** SELL when SAUCE is >=5% above the agent's average buy price. */
  sellGainPct: 5,
  /** HBAR spent on a rule-based BUY. */
  tradeSizeHbar: 10,
  /** HBAR spent on the documented Day-1 first swap (manual trigger). */
  firstSwapHbar: 5,
};

/**
 * Minimal .env loader (no dependency): KEY=VALUE lines, `#` comments
 * ignored. agent/.env is gitignored — the operator key never leaves the
 * builder's machine and is never committed. Run from the agent/ directory.
 */
export function loadEnv(): void {
  const envPath = join(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    const value = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

export interface AgentEnv {
  operatorId: string;
  /** Testnet-only operator key, or null when not configured (read-only mode). */
  operatorKey: string | null;
  /** Optional override; otherwise resolved from the mirror node at runtime. */
  operatorEvmAddress: string | null;
  /** Default true: log the would-be swap, send nothing. */
  dryRun: boolean;
}

export function readEnv(): AgentEnv {
  loadEnv();
  return {
    operatorId: process.env.HEDERA_OPERATOR_ID ?? OPERATOR_ID,
    operatorKey: process.env.HEDERA_OPERATOR_KEY ?? null,
    operatorEvmAddress: process.env.HEDERA_OPERATOR_EVM_ADDRESS ?? null,
    dryRun: (process.env.DRY_RUN ?? "true").toLowerCase() !== "false",
  };
}
