/**
 * Validate the canonical server response after creating a wallet profile.
 * A malformed response must never link local recovery material to an
 * untrusted/ambiguous server wallet identifier.
 */
export function validateWalletCreateResponse(data, expectedName = "") {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !data.wallet || typeof data.wallet !== "object" || Array.isArray(data.wallet)) {
    throw new Error("The server returned an invalid wallet creation response. Your local wallet remains saved; refresh Wallets before retrying.");
  }
  const wallet = data.wallet;
  const id = typeof wallet.id === "string" ? wallet.id.trim() : "";
  const walletNumber = wallet.wallet_number == null ? "" : String(wallet.wallet_number).trim();
  const name = typeof wallet.name === "string" ? wallet.name.trim() : "";
  if (!id) throw new Error("The server did not return a valid wallet ID. Your local wallet remains saved.");
  if (!/^\d{11}$/.test(walletNumber)) {
    throw new Error("The server did not return a valid 11-digit wallet ID number. Your local wallet remains saved.");
  }
  if (!name || (expectedName && name !== String(expectedName).trim())) {
    throw new Error("The server returned a wallet name that does not match the requested wallet. Your local wallet remains saved.");
  }
  if (wallet.active !== true) {
    throw new Error("The server did not confirm the newly created wallet as active. Your local wallet remains saved.");
  }
  return Object.freeze({ id, walletNumber, name, active: true });
}
