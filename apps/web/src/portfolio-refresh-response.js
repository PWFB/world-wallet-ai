const VALID_SYNC_NETWORKS = new Set(["bitcoin", "ethereum", "bnb", "polygon", "solana_mainnet", "sepolia", "solana_devnet"]);
const normalizeNetwork = value => String(value || "").trim().toLowerCase().replace(/[\\s-]+/g, "_");
const normalizeAsset = value => String(value || "").trim().toUpperCase();
const finiteNonNegative = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

/**
 * Accept a refresh snapshot only when it belongs to the wallet that initiated
 * the request. A chain update is considered synced only when its network,
 * asset, and numeric balance agree with the same response's asset snapshot.
 */
export function validatePortfolioRefreshResponse(data, expectedWalletId) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Wallet refresh returned an invalid response. Existing portfolio data was retained.");
  }
  const wallet = data.wallet;
  const returnedWalletId = String(wallet?.wallet_id || wallet?.id || "");
  if (!expectedWalletId || returnedWalletId !== String(expectedWalletId)) {
    throw new Error("Wallet refresh response did not match the active wallet. Existing portfolio data was retained.");
  }
  if (!Array.isArray(data.assets) || !Array.isArray(data.updates)) {
    throw new Error("Wallet refresh omitted its asset snapshot or chain update list. Existing portfolio data was retained.");
  }
  const updates = data.updates.filter(update => {
    if (!update || typeof update !== "object" || Array.isArray(update)) return false;
    const network = normalizeNetwork(update.network);
    const asset = normalizeAsset(update.asset);
    if (!VALID_SYNC_NETWORKS.has(network) || !asset || !finiteNonNegative(update.balance)) return false;
    return data.assets.some(row => {
      if (!row || typeof row !== "object") return false;
      const rowNetwork = normalizeNetwork(row.network);
      const rowAsset = normalizeAsset(row.symbol || row.asset);
      const rowBalance = row.available_balance ?? row.balance;
      return rowNetwork === network && rowAsset === asset
        && finiteNonNegative(rowBalance) && Number(rowBalance) === Number(update.balance);
    });
  }).map(update => Object.freeze({
    network: normalizeNetwork(update.network),
    asset: normalizeAsset(update.asset),
    balance: Number(update.balance),
  }));
  return Object.freeze({ wallet, assets: data.assets, updates: Object.freeze(updates) });
}
