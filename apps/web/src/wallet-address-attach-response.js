const EVM_NETWORKS = new Set(["ethereum", "bnb", "polygon", "sepolia"]);

export function validateWalletAddressAttachResponse(data, expectedWalletId, expectedNetwork, expectedAddress) {
  const walletId = String(expectedWalletId || "").trim();
  const network = String(expectedNetwork || "").trim().toLowerCase();
  const address = String(expectedAddress || "").trim();
  if (!walletId || !network || !address) {
    throw new Error("The wallet address could not be verified against the selected wallet.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      data.status !== "connected" ||
      String(data.wallet_id || "") !== walletId ||
      !data.address || typeof data.address !== "object" || Array.isArray(data.address) ||
      String(data.address.network || "").trim().toLowerCase() !== network ||
      typeof data.address.address !== "string" ||
      (EVM_NETWORKS.has(network)
        ? data.address.address.trim().toLowerCase() !== address.toLowerCase()
        : data.address.address.trim() !== address) ||
      typeof data.address.ownership_verified !== "boolean") {
    throw new Error("The server response did not confirm this exact public address on the selected wallet. The address remains unconfirmed; retry Wallets sync.");
  }
  return Object.freeze({
    walletId,
    network,
    address: data.address.address.trim(),
    ownershipVerified: data.address.ownership_verified,
  });
}
