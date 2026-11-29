export function validateWalletActivationResponse(data, expectedWalletId) {
  const expectedId = String(expectedWalletId || "").trim();
  const wallet = data && typeof data === "object" && !Array.isArray(data) ? data.wallet : null;
  if (!expectedId || !wallet || typeof wallet !== "object" || Array.isArray(wallet) ||
      String(wallet.id || "").trim() !== expectedId ||
      typeof wallet.name !== "string" || !wallet.name.trim() ||
      !/^\\d{11}$/.test(String(wallet.wallet_number || "")) ||
      wallet.active !== true) {
    throw new Error("The server did not confirm the selected wallet as active. Refresh Wallets before continuing.");
  }
  return Object.freeze({
    id: expectedId,
    name: wallet.name.trim(),
    walletNumber: String(wallet.wallet_number),
    active: true,
  });
}
