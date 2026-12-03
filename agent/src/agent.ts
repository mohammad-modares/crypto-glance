/**
 * Hedera DeFi Agent — run loop: quote -> decide -> execute -> ledger.
 *
 * ETHGlobal Agentic Markets, Dec 2026. NEW code, written during the event.
 *
 * Commands (run from agent/):
 *   npm run agent:quote       quote: 5 HBAR -> SAUCE (needs key in .env —
 *                               the SDK pays the small query fee from the
 *                               operator account, even for read-only calls)
 *   npm run agent:preflight   associate SAUCE + USDC on the operator (needs key)
 *   npm run agent:once        one decision cycle (quote, decide, maybe swap)
 *   npm run agent:swap        explicit manual swap, e.g. the Day-1 first swap
 *                             (BUY side, default). SELL side:
 *                             `npm run agent:swap -- --side sell
 *                              --amount-sauce 50 --reason sell-test`
 *   npm run agent:watch       `once` now, then hourly
 *
 * Safety: DRY_RUN defaults to true — the agent logs the would-be swap
 * and sends nothing. Set DRY_RUN=false in agent/.env for a real swap.
 * The operator key is testnet-only and never committed (agent/.env is
 * gitignored). No transaction is ever signed without the key in .env.
 */
import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
} from "@hiero-ledger/sdk";
import {
  GUARDS,
  HBAR_DECIMALS,
  SAUCE_DECIMALS,
  SAUCE_ID,
  readEnv,
  type AgentEnv,
} from "./config.js";
import { decide, validateManualSell } from "./strategy.js";
import { getAccount, getTokenBalances } from "./mirror.js";
import {
  amountOutMinBaseUnits,
  amountOutMinTinybars,
  quoteHbarOut,
  quoteSauceOut,
  sauceToBaseUnits,
  swapHbarForSauce,
  swapSauceForHbar,
} from "./saucerswap.js";
import {
  appendLedger,
  avgBuySaucePerHbar,
  lastSaucePerHbar,
  tradesToday,
} from "./ledger.js";
import { associateMissing, checkAssociations } from "./preflight.js";

function parseOperatorKey(raw: string): PrivateKey {
  const hex = raw.startsWith("0x") ? raw.slice(2) : raw;
  // ECDSA keys from the Hedera portal are DER-encoded (start with 3030);
  // a bare 32-byte hex key is ED25519.
  if (hex.toLowerCase().startsWith("3030")) return PrivateKey.fromStringECDSA(raw);
  return PrivateKey.fromString(raw);
}

function buildClient(env: AgentEnv, needKey: boolean): Client {
  // Check before constructing the client: Client.forTestnet() opens
  // network channels that keep the process alive, so a throw after it
  // would hang the CLI instead of exiting.
  if (!env.operatorKey && needKey) {
    throw new Error(
      "HEDERA_OPERATOR_KEY is not set — add the testnet key to agent/.env (never commit it).",
    );
  }
  const client = Client.forTestnet();
  if (env.operatorKey) {
    client.setOperator(
      AccountId.fromString(env.operatorId),
      parseOperatorKey(env.operatorKey),
    );
  }
  client.setDefaultMaxTransactionFee(new Hbar(10));
  return client;
}

async function resolveToAddress(env: AgentEnv): Promise<string> {
  if (env.operatorEvmAddress) return env.operatorEvmAddress;
  const info = await getAccount(env.operatorId);
  return info.evmAddress;
}

function argValue(name: string, fallback: string): string {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] !== undefined ? process.argv[idx + 1] : fallback;
}

async function cmdQuote(env: AgentEnv): Promise<void> {
  const amount = Number(argValue("--amount", "5"));
  // NOTE: ContractCallQuery needs an operator even for read-only calls
  // (the SDK pays the small query fee from the operator account).
  const client = buildClient(env, true);
  const q = await quoteSauceOut(client, amount);
  console.log(`[agent] quote: ${q.hbarIn} HBAR -> ${q.sauceOut.toFixed(6)} SAUCE`);
  console.log(`[agent] price: ${q.saucePerHbar.toFixed(4)} SAUCE/HBAR (router 0.0.19264, WHBAR 0.0.15058)`);
  client.close();
}

async function cmdPreflight(env: AgentEnv): Promise<void> {
  const client = buildClient(env, true);
  const before = await checkAssociations(env.operatorId);
  console.log(`[agent] associations before: SAUCE=${before.sauce} USDC=${before.usdc}`);
  const res = await associateMissing(client, env.operatorId);
  if (res.associated.length === 0) {
    console.log("[agent] preflight: SAUCE + USDC already associated, nothing to do");
  } else {
    console.log(`[agent] preflight: associated ${res.associated.join(", ")} — status ${res.status}`);
  }
  client.close();
}

interface Balances {
  hbar: number;
  sauce: number;
}

async function readBalances(operatorId: string): Promise<Balances> {
  const [account, tokens] = await Promise.all([
    getAccount(operatorId),
    getTokenBalances(operatorId),
  ]);
  return {
    hbar: account.balanceTinybars / 10 ** HBAR_DECIMALS,
    sauce: (tokens.get(SAUCE_ID) ?? 0) / 10 ** SAUCE_DECIMALS,
  };
}

async function cmdOnce(env: AgentEnv, run: "once" | "watch"): Promise<void> {
  const client = buildClient(env, false);
  const quote = await quoteSauceOut(client, GUARDS.tradeSizeHbar);
  const balances = await readBalances(env.operatorId);
  const decision = decide({
    saucePerHbar: quote.saucePerHbar,
    lastSaucePerHbar: lastSaucePerHbar(),
    avgBuySaucePerHbar: avgBuySaucePerHbar(),
    hbarBalance: balances.hbar,
    sauceBalance: balances.sauce,
    tradesToday: tradesToday(),
  });
  console.log(`[agent] quote ${quote.saucePerHbar.toFixed(4)} SAUCE/HBAR | HBAR ${balances.hbar} | SAUCE ${balances.sauce}`);
  console.log(`[agent] decision: ${decision.decision} — ${decision.reason}`);

  const entry = {
    run,
    hbarBalance: balances.hbar,
    sauceBalance: balances.sauce,
    quoteSaucePerHbar: quote.saucePerHbar,
    lastSaucePerHbar: lastSaucePerHbar(),
    decision: decision.decision,
    reason: decision.reason,
    manual: false,
    dryRun: env.dryRun,
    amountHbar: decision.amountHbar > 0 ? decision.amountHbar : null,
    amountSauce: decision.amountSauce > 0 ? decision.amountSauce : null,
    txId: null as string | null,
    hashscanUrl: null as string | null,
    status: null as string | null,
  };

  if (decision.decision === "HOLD") {
    appendLedger(entry);
    console.log("[agent] HOLD — logged, no transaction");
    client.close();
    return;
  }

  if (env.dryRun) {
    console.log(`[agent] DRY_RUN=true — would ${decision.decision} (no transaction sent)`);
    appendLedger(entry);
    client.close();
    return;
  }
  if (!env.operatorKey) {
    console.log("[agent] no operator key — decision logged as dry-run, nothing sent");
    appendLedger({ ...entry, dryRun: true });
    client.close();
    return;
  }

  // Real execution: associate first if needed, then swap.
  const assoc = await checkAssociations(env.operatorId);
  if (decision.decision === "BUY" && !assoc.sauce) {
    const res = await associateMissing(client, env.operatorId);
    console.log(`[agent] preflight association: ${res.status}`);
    if (res.status !== "SUCCESS") throw new Error(`association failed: ${res.status}`);
  }

  const to = await resolveToAddress(env);
  if (decision.decision === "BUY") {
    const q = await quoteSauceOut(client, decision.amountHbar);
    const res = await swapHbarForSauce(client, {
      hbarIn: decision.amountHbar,
      amountOutMinBaseUnits: amountOutMinBaseUnits(q.sauceOut),
      toEvmAddress: to,
    });
    console.log(`[agent] BUY executed: ${decision.amountHbar} HBAR -> SAUCE, tx ${res.txId} (${res.status})`);
    console.log(`[agent] ${res.hashscanUrl}`);
    appendLedger({ ...entry, txId: res.txId, hashscanUrl: res.hashscanUrl, status: res.status });
  } else {
    // SELL: sell exactly decision.amountSauce — the full SAUCE balance,
    // sized by the strategy (never re-derived from balances here).
    // Min-out comes from a SAUCE->HBAR quote at that exact size, never
    // from the inverted BUY quote (wrong rate, wrong price impact).
    const sauceBaseUnits = sauceToBaseUnits(decision.amountSauce);
    const sellQuote = await quoteHbarOut(client, sauceBaseUnits);
    console.log(
      `[agent] sell quote: ${decision.amountSauce} SAUCE -> ` +
        `~${sellQuote.hbarOut.toFixed(4)} HBAR (${sellQuote.hbarPerSauce.toFixed(6)} HBAR/SAUCE)`,
    );
    const res = await swapSauceForHbar(client, {
      operatorId: env.operatorId,
      sauceInBaseUnits: sauceBaseUnits,
      amountOutMinTinybars: amountOutMinTinybars(sellQuote.hbarOut),
      toEvmAddress: to,
    });
    console.log(`[agent] SELL executed: ${decision.amountSauce} SAUCE -> HBAR, tx ${res.txId} (${res.status})`);
    console.log(`[agent] ${res.hashscanUrl}`);
    appendLedger({ ...entry, txId: res.txId, hashscanUrl: res.hashscanUrl, status: res.status });
  }
  client.close();
}

async function cmdSwap(env: AgentEnv): Promise<void> {
  const side = argValue("--side", "buy").toLowerCase();
  if (side !== "buy" && side !== "sell") {
    throw new Error(`--side must be "buy" or "sell"`);
  }
  const reason = argValue("--reason", side === "sell" ? "manual-sell" : "manual-first-swap");
  if (side === "sell") {
    await cmdSwapSell(env, reason);
    return;
  }
  await cmdSwapBuy(env, reason);
}

async function cmdSwapBuy(env: AgentEnv, reason: string): Promise<void> {
  const amount = Number(argValue("--amount", String(GUARDS.firstSwapHbar)));
  if (!Number.isFinite(amount) || amount <= 0 || amount > GUARDS.maxHbarPerTrade) {
    throw new Error(`--amount must be > 0 and <= ${GUARDS.maxHbarPerTrade} HBAR (guard)`);
  }
  const client = buildClient(env, !env.dryRun);
  const balances = await readBalances(env.operatorId);
  if (balances.hbar < GUARDS.minHbarFloor + amount) {
    throw new Error(
      `HBAR balance ${balances.hbar} is below floor ${GUARDS.minHbarFloor} + ${amount} — refusing`,
    );
  }
  if (tradesToday() >= GUARDS.maxTradesPerDay) {
    throw new Error(`daily trade limit reached (${GUARDS.maxTradesPerDay}/day)`);
  }
  const quote = await quoteSauceOut(client, amount);
  console.log(`[agent] manual swap: ${amount} HBAR -> ~${quote.sauceOut.toFixed(2)} SAUCE (${quote.saucePerHbar.toFixed(2)}/HBAR)`);
  const entry = {
    run: "swap" as const,
    hbarBalance: balances.hbar,
    sauceBalance: balances.sauce,
    quoteSaucePerHbar: quote.saucePerHbar,
    lastSaucePerHbar: lastSaucePerHbar(),
    decision: "BUY" as const,
    reason: `manual swap (${reason})`,
    manual: true,
    dryRun: env.dryRun,
    amountHbar: amount,
    amountSauce: null as number | null,
    txId: null as string | null,
    hashscanUrl: null as string | null,
    status: null as string | null,
  };
  if (env.dryRun) {
    console.log("[agent] DRY_RUN=true — would swap (no transaction sent)");
    appendLedger(entry);
    client.close();
    return;
  }
  const assoc = await checkAssociations(env.operatorId);
  if (!assoc.sauce) {
    const res = await associateMissing(client, env.operatorId);
    console.log(`[agent] preflight association: ${res.status}`);
    if (res.status !== "SUCCESS") throw new Error(`association failed: ${res.status}`);
  }
  const to = await resolveToAddress(env);
  const res = await swapHbarForSauce(client, {
    hbarIn: amount,
    amountOutMinBaseUnits: amountOutMinBaseUnits(quote.sauceOut),
    toEvmAddress: to,
  });
  console.log(`[agent] swap executed: ${amount} HBAR -> SAUCE, tx ${res.txId} (${res.status})`);
  console.log(`[agent] ${res.hashscanUrl}`);
  appendLedger({ ...entry, txId: res.txId, hashscanUrl: res.hashscanUrl, status: res.status });
  client.close();
}

/**
 * Manual SAUCE -> HBAR sell (Day-2 test path). Same guards as a BUY,
 * mapped to the sell side (see validateManualSell): the quoted HBAR out
 * must fit the 10 HBAR max-per-trade cap, the HBAR balance must keep the
 * 20 HBAR fee-reserve floor, max 2 trades/day, 1% slippage, 5-min
 * deadline. No token association is needed for a sell (receiving HBAR
 * needs none; SAUCE was associated on Day 1).
 */
async function cmdSwapSell(env: AgentEnv, reason: string): Promise<void> {
  const sauceIn = Number(argValue("--amount-sauce", "0"));
  if (!Number.isFinite(sauceIn) || sauceIn <= 0) {
    throw new Error("--amount-sauce must be a number > 0 (e.g. --amount-sauce 50)");
  }
  const client = buildClient(env, !env.dryRun);
  const balances = await readBalances(env.operatorId);
  if (sauceIn > balances.sauce) {
    throw new Error(
      `--amount-sauce ${sauceIn} exceeds SAUCE balance ${balances.sauce.toFixed(6)} — refusing`,
    );
  }
  if (tradesToday() >= GUARDS.maxTradesPerDay) {
    throw new Error(`daily trade limit reached (${GUARDS.maxTradesPerDay}/day)`);
  }
  const sauceBaseUnits = sauceToBaseUnits(sauceIn);
  const quote = await quoteHbarOut(client, sauceBaseUnits);
  const problem = validateManualSell({
    sauceIn,
    sauceBalance: balances.sauce,
    hbarOut: quote.hbarOut,
    hbarBalance: balances.hbar,
    tradesToday: tradesToday(),
  });
  if (problem !== null) {
    throw new Error(`manual sell refused: ${problem}`);
  }
  console.log(
    `[agent] manual sell: ${sauceIn} SAUCE -> ~${quote.hbarOut.toFixed(4)} HBAR ` +
      `(${quote.hbarPerSauce.toFixed(6)} HBAR/SAUCE)`,
  );
  const entry = {
    run: "swap" as const,
    hbarBalance: balances.hbar,
    sauceBalance: balances.sauce,
    quoteSaucePerHbar: 1 / quote.hbarPerSauce,
    lastSaucePerHbar: lastSaucePerHbar(),
    decision: "SELL" as const,
    reason: `manual sell (${reason})`,
    manual: true,
    dryRun: env.dryRun,
    amountHbar: null as number | null,
    amountSauce: sauceIn,
    txId: null as string | null,
    hashscanUrl: null as string | null,
    status: null as string | null,
  };
  if (env.dryRun) {
    console.log("[agent] DRY_RUN=true — would sell (no transaction sent)");
    appendLedger(entry);
    client.close();
    return;
  }
  const to = await resolveToAddress(env);
  const res = await swapSauceForHbar(client, {
    operatorId: env.operatorId,
    sauceInBaseUnits: sauceBaseUnits,
    amountOutMinTinybars: amountOutMinTinybars(quote.hbarOut),
    toEvmAddress: to,
  });
  console.log(`[agent] sell executed: ${sauceIn} SAUCE -> HBAR, tx ${res.txId} (${res.status})`);
  console.log(`[agent] ${res.hashscanUrl}`);
  appendLedger({ ...entry, txId: res.txId, hashscanUrl: res.hashscanUrl, status: res.status });
  client.close();
}

async function main(): Promise<void> {
  const env = readEnv();
  const cmd = process.argv[2] ?? "once";
  console.log(`[agent] operator ${env.operatorId} (testnet) | DRY_RUN=${env.dryRun}`);
  try {
    if (cmd === "quote") await cmdQuote(env);
    else if (cmd === "preflight") await cmdPreflight(env);
    else if (cmd === "once") await cmdOnce(env, "once");
    else if (cmd === "swap") await cmdSwap(env);
    else if (cmd === "watch") {
      await cmdOnce(env, "watch");
      console.log("[agent] watch: repeating every 60 minutes (Ctrl+C to stop)");
      setInterval(() => {
        void cmdOnce(env, "watch").catch((err) => console.error("[agent] watch run failed:", err));
      }, 3_600_000);
    } else {
      throw new Error(`unknown command: ${cmd} (quote|preflight|once|swap|watch)`);
    }
  } catch (err) {
    console.error("[agent] FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

await main();
