export function validateWalletListResponse(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.wallets)) {
    throw new Error("The server returned an invalid wallet list. Refresh Wallets and try again.");
  }
  const seenIds = new Set();
  const wallets = data.wallets.map(wallet => {
    if (!wallet || typeof wallet !== "object" || Array.isArray(wallet)) {
      throw new Error("The server returned an invalid wallet record. Refresh Wallets and try again.");
    }
    const id = typeof wallet.id === "string" ? wallet.id.trim() : "";
    if (!id || seenIds.has(id)) throw new Error("The server returned a missing or duplicate wallet ID. Refresh Wallets and try again.");
    seenIds.add(id);
    return wallet;
  });
  const flaggedActive = wallets.filter(wallet => wallet.active === true);
  if (flaggedActive.length > 1) throw new Error("The server returned conflicting active wallets. Refresh Wallets before continuing.");
  const explicitActiveId = data.active_wallet_id == null ? "" : String(data.active_wallet_id).trim();
  if (explicitActiveId && !seenIds.has(explicitActiveId)) {
    throw new Error("The server's active wallet is not present in the wallet list. Refresh Wallets before continuing.");
  }
  if (explicitActiveId && flaggedActive.length && flaggedActive[0].id !== explicitActiveId) {
    throw new Error("The server returned conflicting active wallet selections. Refresh Wallets before continuing.");
  }
  return { wallets, activeWalletId: explicitActiveId || flaggedActive[0]?.id || "" };
}
