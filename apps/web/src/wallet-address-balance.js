/**
 * Validate that a per-address balance response is bound to the exact request.
 * This endpoint is read-only; mismatched identity or ownership metadata must
 * never be rendered as a balance for the requested address.
 */
export function validateWalletAddressBalanceResponse(data, expected) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The balance provider returned an invalid response. Balance remains unavailable.");
  }

  const walletId = String(expected?.walletId || "");
  const network = String(expected?.network || "");
  const address = String(expected?.address || "").trim();
  const isEvm = ["ethereum", "sepolia", "bnb", "polygon"].includes(network);
  const sameAddress = isEvm
    ? String(data.address || "").trim().toLowerCase() === address.toLowerCase()
    : String(data.address || "").trim() === address;

  if (!walletId || !network || !address || data.wallet_id !== walletId || data.network !== network || !sameAddress) {
    throw new Error("The balance response did not match the selected wallet, network, and address. Balance remains unavailable.");
  }

  const balance = typeof data.balance === "number" || (typeof data.balance === "string" && data.balance.trim() !== "")
    ? Number(data.balance)
    : NaN;
  if (!Number.isFinite(balance) || balance < 0 || typeof data.asset !== "string" || !data.asset.trim()) {
    throw new Error("The balance provider returned incomplete or invalid data. Balance remains unavailable; no zero balance was assumed.");
  }

  if (data.read_only !== true || typeof data.ownership_verified !== "boolean" || typeof data.spend_eligible !== "boolean") {
    throw new Error("The balance response is missing its read-only or ownership status. Balance remains unavailable.");
  }

  const expectedVerified = expected?.ownershipVerified === true;
  const expectedScope = expectedVerified ? "verified_wallet" : "public_address_preview";
  if (data.ownership_verified !== expectedVerified || data.balance_scope !== expectedScope) {
    throw new Error("The address ownership status changed. Refresh the saved wallet addresses before using this balance.");
  }

  const expectedSpendEligible = data.ownership_verified && network !== "polygon";
  if (data.spend_eligible !== expectedSpendEligible) {
    throw new Error("The balance provider returned inconsistent spend-eligibility metadata. Balance remains unavailable.");
  }

  return Object.freeze({
    balance,
    asset: data.asset.trim(),
    syncedAt: data.synced_at || null,
    ownershipVerified: data.ownership_verified,
    spendEligible: data.spend_eligible,
  });
}
