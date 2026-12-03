/**
 * Hedera DeFi Agent — SaucerSwap V1 calls (testnet).
 *
 * Quote: `getAmountsOut` via the Hedera SDK `ContractCallQuery`
 * (consensus node). NOTE: the SDK requires an operator on the client
 * even for this read-only call — the small query fee is paid from the
 * operator account, so `agent:quote` needs HEDERA_OPERATOR_KEY in .env
 * (testnet only). Do NOT quote via mirror-node REST contract calls or
 * the HashIO JSON-RPC relay — both proved unreliable from the build
 * machine on Day 1.
 *
 * Swap: `swapExactETHForTokens` via `ContractExecuteTransaction`, HBAR
 * attached as `msg.value`. Demo pair is HBAR <-> SAUCE only: there is no
 * WHBAR/USDC pool on SaucerSwap V1 testnet (verified 3 Dec 2026).
 *
 * Token IDs -> EVM addresses are long-zero addresses (shard 0, realm 0),
 * computed from the numeric ID. The swap `to` (recipient) address is the
 * operator's real `evm_address` from the mirror node — NEVER computed
 * from the account ID with `AccountId.toSolidityAddress()` (that gives
 * a different, wrong address for accounts created with an ECDSA key).
 */
import {
  AccountAllowanceApproveTransaction,
  AccountId,
  Client,
  ContractCallQuery,
  ContractExecuteTransaction,
  ContractFunctionParameters,
  Hbar,
  TokenId,
} from "@hiero-ledger/sdk";
import {
  GUARDS,
  HBAR_DECIMALS,
  HASHSCAN_TX,
  ROUTER_ID,
  SAUCE_DECIMALS,
  SAUCE_ID,
} from "./config.js";

/** Long-zero EVM address for a Hedera entity num (shard 0, realm 0). */
export function longZeroAddress(num: number): string {
  return `0x${num.toString(16).padStart(40, "0")}`;
}

/** EVM addresses of the V1 pair tokens (verified 3 Dec 2026). */
export const WHBAR_EVM = longZeroAddress(15058); // 0.0.15058
export const SAUCE_EVM = longZeroAddress(1183558); // 0.0.1183558
const PATH_HBAR_TO_SAUCE = [WHBAR_EVM, SAUCE_EVM];
const PATH_SAUCE_TO_HBAR = [SAUCE_EVM, WHBAR_EVM];

export interface Quote {
  hbarIn: number;
  sauceOut: number;
  /** SAUCE received per 1 HBAR at the quoted size. */
  saucePerHbar: number;
  amountInTinybars: number;
  amountOutBaseUnits: number;
}

/** Read-only quote: how much SAUCE does `hbarIn` HBAR buy right now? */
export async function quoteSauceOut(client: Client, hbarIn: number): Promise<Quote> {
  const amountInTinybars = Math.round(hbarIn * 10 ** HBAR_DECIMALS);
  const params = new ContractFunctionParameters()
    .addUint256(amountInTinybars)
    .addAddressArray(PATH_HBAR_TO_SAUCE);
  const result = await new ContractCallQuery()
    .setContractId(ROUTER_ID)
    .setGas(100_000)
    .setFunction("getAmountsOut", params)
    .execute(client);
  // getAmountsOut returns uint256[] — decode via getResult; the single
  // return value is itself an array [amountIn, amountOut].
  const decoded = result.getResult(["uint256[]"]) as unknown as [
    { toString(): string }[],
  ];
  const amounts = decoded[0];
  if (!Array.isArray(amounts) || amounts.length < 2) {
    throw new Error("getAmountsOut returned an unexpected result shape");
  }
  const amountOutBaseUnits = Number(amounts[1].toString());
  const sauceOut = amountOutBaseUnits / 10 ** SAUCE_DECIMALS;
  return {
    hbarIn,
    sauceOut,
    saucePerHbar: sauceOut / hbarIn,
    amountInTinybars,
    amountOutBaseUnits,
  };
}

/** Minimum SAUCE out for a quoted amount, after the slippage tolerance. */
export function amountOutMinBaseUnits(
  sauceOut: number,
  slippageBps: number = GUARDS.slippageBps,
): number {
  return Math.floor(sauceOut * 10 ** SAUCE_DECIMALS * (1 - slippageBps / 10_000));
}

/** SAUCE (whole units) -> base units (6 dp). Also the exact token
 *  allowance the router gets for a sell: the approval is for exactly
 *  this amount, never unlimited. */
export function sauceToBaseUnits(sauce: number): number {
  return Math.floor(sauce * 10 ** SAUCE_DECIMALS);
}

export interface SellQuote {
  /** SAUCE in, in base units (6 dp). */
  sauceInBaseUnits: number;
  /** HBAR out (8 dp). */
  hbarOut: number;
  /** HBAR received per 1 SAUCE at the quoted size. */
  hbarPerSauce: number;
  amountOutTinybars: number;
}

/**
 * Read-only quote: how much HBAR does `sauceInBaseUnits` SAUCE buy right
 * now? Same `getAmountsOut` call as the BUY quote, but with the reversed
 * path (SAUCE -> WHBAR). The SELL min-out MUST come from this quote at
 * the actual sell size — inverting the BUY quote (HBAR -> SAUCE at the
 * 10 HBAR trade size) gives the wrong rate and the wrong price impact.
 */
export async function quoteHbarOut(
  client: Client,
  sauceInBaseUnits: number,
): Promise<SellQuote> {
  const params = new ContractFunctionParameters()
    .addUint256(sauceInBaseUnits)
    .addAddressArray(PATH_SAUCE_TO_HBAR);
  const result = await new ContractCallQuery()
    .setContractId(ROUTER_ID)
    .setGas(100_000)
    .setFunction("getAmountsOut", params)
    .execute(client);
  const decoded = result.getResult(["uint256[]"]) as unknown as [
    { toString(): string }[],
  ];
  const amounts = decoded[0];
  if (!Array.isArray(amounts) || amounts.length < 2) {
    throw new Error("getAmountsOut returned an unexpected result shape");
  }
  const amountOutTinybars = Number(amounts[1].toString());
  const hbarOut = amountOutTinybars / 10 ** HBAR_DECIMALS;
  return {
    sauceInBaseUnits,
    hbarOut,
    hbarPerSauce: hbarOut / (sauceInBaseUnits / 10 ** SAUCE_DECIMALS),
    amountOutTinybars,
  };
}

/** Minimum HBAR out (tinybars) for a quoted amount, after the slippage tolerance. */
export function amountOutMinTinybars(
  hbarOut: number,
  slippageBps: number = GUARDS.slippageBps,
): number {
  return Math.floor(hbarOut * 10 ** HBAR_DECIMALS * (1 - slippageBps / 10_000));
}

/** Swap deadline as a unix timestamp (seconds). Pure (testable). */
export function deadlineUnixFrom(
  nowMs: number,
  secondsFromNow: number = GUARDS.deadlineSeconds,
): number {
  return Math.floor(nowMs / 1000) + secondsFromNow;
}

export interface SwapResult {
  txId: string;
  status: string;
  hashscanUrl: string;
}

function swapDeadlineUnix(): number {
  return deadlineUnixFrom(Date.now());
}

/** Execute HBAR -> SAUCE. `toEvmAddress` must be the operator's real evm_address. */
export async function swapHbarForSauce(
  client: Client,
  args: { hbarIn: number; amountOutMinBaseUnits: number; toEvmAddress: string },
): Promise<SwapResult> {
  const params = new ContractFunctionParameters()
    .addUint256(args.amountOutMinBaseUnits)
    .addAddressArray(PATH_HBAR_TO_SAUCE)
    .addAddress(args.toEvmAddress)
    .addUint256(swapDeadlineUnix());
  const tx = await new ContractExecuteTransaction()
    .setContractId(ROUTER_ID)
    .setGas(300_000)
    .setPayableAmount(new Hbar(args.hbarIn))
    .setFunction("swapExactETHForTokens", params)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const txId = tx.transactionId.toString();
  return { txId, status: receipt.status.toString(), hashscanUrl: `${HASHSCAN_TX}/${txId}` };
}

/**
 * Execute SAUCE -> HBAR (Day-2 path: only fires after a BUY, so it is
 * untested on Day 1). The router needs a token allowance first
 * (HIP-583): the operator approves the router to spend the SAUCE, then
 * the swap pulls it. Receiving HBAR needs no token association.
 */
export async function swapSauceForHbar(
  client: Client,
  args: {
    operatorId: string;
    sauceInBaseUnits: number;
    amountOutMinTinybars: number;
    toEvmAddress: string;
  },
): Promise<SwapResult> {
  const approveTx = await new AccountAllowanceApproveTransaction()
    .approveTokenAllowance(
      TokenId.fromString(SAUCE_ID),
      AccountId.fromString(args.operatorId),
      AccountId.fromString(ROUTER_ID),
      args.sauceInBaseUnits,
    )
    .execute(client);
  const approveReceipt = await approveTx.getReceipt(client);
  if (approveReceipt.status.toString() !== "SUCCESS") {
    throw new Error(`SAUCE allowance approval failed: ${approveReceipt.status.toString()}`);
  }
  const params = new ContractFunctionParameters()
    .addUint256(args.sauceInBaseUnits)
    .addUint256(args.amountOutMinTinybars)
    .addAddressArray(PATH_SAUCE_TO_HBAR)
    .addAddress(args.toEvmAddress)
    .addUint256(swapDeadlineUnix());
  const tx = await new ContractExecuteTransaction()
    .setContractId(ROUTER_ID)
    // 1,000,000 gas: the Day-2 test sell reverted at 400,000 with an inner
    // INSUFFICIENT_GAS (mirror: tx 0.0.11607222@1796323891.835530146) — the
    // SELL path does more on-chain work than the BUY (HTS transferFrom via
    // precompile + pair swap + WHBAR unwrap + HBAR send). The standalone
    // allowance approval in the same run SUCCEEDED, so the revert was gas,
    // not approval or slippage. Unused gas is not charged.
    .setGas(1_000_000)
    .setFunction("swapExactTokensForETH", params)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const txId = tx.transactionId.toString();
  return { txId, status: receipt.status.toString(), hashscanUrl: `${HASHSCAN_TX}/${txId}` };
}
