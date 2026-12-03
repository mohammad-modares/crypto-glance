/**
 * Hedera DeFi Agent — preflight: token association.
 *
 * A Hedera account cannot receive an HTS token until it has associated
 * it. The operator (0.0.11607222) had NO token relationships on 3 Dec,
 * so before the first swap that returns SAUCE (or USDC) the agent must
 * submit a TokenAssociateTransaction for both. One-time, cheap.
 * (max_automatic_token_associations is -1/unlimited on this account, so
 * a swap would probably not revert on this ground — the explicit
 * association removes the doubt entirely.)
 *
 * Run standalone: `npm run agent:preflight` (needs HEDERA_OPERATOR_KEY
 * in agent/.env). Also called by `agent:once` / `agent:swap` before any
 * real (non-dry-run) execution.
 */
import { Client, TokenAssociateTransaction, TokenId } from "@hiero-ledger/sdk";
import { SAUCE_ID, USDC_ID } from "./config.js";
import { getTokenBalances } from "./mirror.js";

export interface AssociationState {
  sauce: boolean;
  usdc: boolean;
}

export async function checkAssociations(operatorId: string): Promise<AssociationState> {
  const balances = await getTokenBalances(operatorId);
  return { sauce: balances.has(SAUCE_ID), usdc: balances.has(USDC_ID) };
}

/** Associate every missing token; returns the receipt status. */
export async function associateMissing(
  client: Client,
  operatorId: string,
): Promise<{ associated: string[]; status: string }> {
  const state = await checkAssociations(operatorId);
  const missing: string[] = [];
  if (!state.sauce) missing.push(SAUCE_ID);
  if (!state.usdc) missing.push(USDC_ID);
  if (missing.length === 0) return { associated: [], status: "ALREADY_ASSOCIATED" };
  const tx = await new TokenAssociateTransaction()
    .setAccountId(operatorId)
    .setTokenIds(missing.map((id) => TokenId.fromString(id)))
    .execute(client);
  const receipt = await tx.getReceipt(client);
  return { associated: missing, status: receipt.status.toString() };
}
