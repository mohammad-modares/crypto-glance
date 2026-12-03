/**
 * Hedera DeFi Agent — append-only audit ledger (agent/ledger.json).
 *
 * Every run appends one entry: inputs, decision, reason, and — when a
 * swap executes — the tx ID + HashScan link. The ledger is committed to
 * the repo, so judges can verify every decision against the public
 * record (mirror node + HashScan). Never edit past entries by hand.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { OPERATOR_ID } from "./config.js";

export type Decision = "BUY" | "SELL" | "HOLD";

export interface LedgerEntry {
  timestamp: string; // ISO
  run: "once" | "swap" | "watch";
  hbarBalance: number;
  sauceBalance: number;
  quoteSaucePerHbar: number;
  lastSaucePerHbar: number | null;
  decision: Decision;
  reason: string;
  /** True for the explicit manual first swap (not a rule-based decision). */
  manual: boolean;
  dryRun: boolean;
  amountHbar: number | null;
  /** SAUCE sold on a SELL (null for BUY/HOLD). */
  amountSauce: number | null;
  txId: string | null;
  hashscanUrl: string | null;
  status: string | null;
}

export interface LedgerFile {
  version: 1;
  operator: string;
  pair: string;
  network: string;
  created: string;
  entries: LedgerEntry[];
}

export const LEDGER_PATH = join(process.cwd(), "ledger.json");

export function readLedger(): LedgerFile {
  if (!existsSync(LEDGER_PATH)) {
    return {
      version: 1,
      operator: OPERATOR_ID,
      pair: "HBAR/SAUCE (SaucerSwap V1 testnet)",
      network: "testnet",
      created: new Date().toISOString(),
      entries: [],
    };
  }
  const parsed = JSON.parse(readFileSync(LEDGER_PATH, "utf8")) as LedgerFile;
  if (!Array.isArray(parsed.entries)) parsed.entries = [];
  return parsed;
}

export function appendLedger(entry: Omit<LedgerEntry, "timestamp">): LedgerEntry {
  const file = readLedger();
  const full: LedgerEntry = { ...entry, timestamp: new Date().toISOString() };
  file.entries.push(full);
  writeFileSync(LEDGER_PATH, JSON.stringify(file, null, 2) + "\n", "utf8");
  return full;
}

/** Most recent recorded quote (any run), or null before the first run. */
export function lastSaucePerHbar(): number | null {
  const entries = readLedger().entries;
  return entries.length > 0 ? entries[entries.length - 1].quoteSaucePerHbar : null;
}

/** Volume-weighted average SAUCE/HBAR paid on executed BUY entries. */
export function avgBuySaucePerHbar(): number | null {
  let num = 0;
  let den = 0;
  for (const e of readLedger().entries) {
    if (e.decision === "BUY" && !e.dryRun && e.amountHbar !== null && e.amountHbar > 0) {
      num += e.quoteSaucePerHbar * e.amountHbar;
      den += e.amountHbar;
    }
  }
  return den > 0 ? num / den : null;
}

/** Executed (non-dry-run) BUY/SELL trades already made today (UTC). */
export function tradesToday(): number {
  const today = new Date().toISOString().slice(0, 10);
  return readLedger().entries.filter(
    (e) =>
      !e.dryRun &&
      (e.decision === "BUY" || e.decision === "SELL") &&
      e.txId !== null &&
      e.timestamp.slice(0, 10) === today,
  ).length;
}
