const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const BITCOIN_ADDRESS = /^(?:bc1[ac-hj-np-z02-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_NETWORKS = new Set(["ethereum", "bnb", "polygon", "sepolia"]);
const SUPPORTED_NETWORKS = new Set([...EVM_NETWORKS, "bitcoin", "solana_mainnet", "solana_devnet"]);

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isValidAddressForNetwork(network, address) {
  if (EVM_NETWORKS.has(network)) return EVM_ADDRESS.test(address);
  if (network === "bitcoin") return BITCOIN_ADDRESS.test(address);
  if (network === "solana_mainnet" || network === "solana_devnet") return SOLANA_ADDRESS.test(address);
  return false;
}

/**
 * Validate and normalize a browser-local encrypted wallet record before it is
 * exposed to the Wallet Vault UI. This never decrypts or transmits key material.
 */
export function validateLocalWalletVaultEntry(entry) {
  if (!isRecord(entry)) return null;
  const walletId = typeof entry.walletId === "string" ? entry.walletId.trim() : "";
  const address = typeof entry.address === "string"
    ? entry.address.trim()
    : (typeof entry.addresses?.ethereum === "string" ? entry.addresses.ethereum.trim() : "");
  if (!walletId || !EVM_ADDRESS.test(address)) return null;
  if (typeof entry.encryptedJson !== "string" || !entry.encryptedJson.trim()) return null;
  if (entry.ownerUserId != null && typeof entry.ownerUserId !== "string") return null;
  if (entry.serverWalletId != null && typeof entry.serverWalletId !== "string") return null;

  const addresses = {};
  if (isRecord(entry.addresses)) {
    for (const [network, rawAddress] of Object.entries(entry.addresses)) {
      if (!SUPPORTED_NETWORKS.has(network) || typeof rawAddress !== "string") continue;
      const normalizedAddress = rawAddress.trim();
      if (isValidAddressForNetwork(network, normalizedAddress)) addresses[network] = normalizedAddress;
    }
  }
  if (!addresses.ethereum && EVM_ADDRESS.test(String(entry.addresses?.ethereum || ""))) {
    addresses.ethereum = String(entry.addresses.ethereum).trim();
  }

  const network = ["ethereum", "bnb", "sepolia"].includes(entry.network) ? entry.network : "ethereum";
  return {
    ...entry,
    walletId,
    serverWalletId: typeof entry.serverWalletId === "string" ? entry.serverWalletId.trim() : "",
    ownerUserId: typeof entry.ownerUserId === "string" ? entry.ownerUserId : "",
    address,
    addresses,
    network,
    name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim().slice(0, 80) : "Wallet",
    walletNumber: entry.walletNumber == null ? "" : String(entry.walletNumber),
    encryptedJson: entry.encryptedJson,
    encryptedMnemonic: typeof entry.encryptedMnemonic === "string" ? entry.encryptedMnemonic : "",
  };
}

/**
 * Return only valid vault records owned by this account. Legacy server-linked
 * records without ownerUserId are visible only when their server wallet ID is
 * present in the authenticated account's wallet list.
 */
export function filterLocalWalletVaultForAccount(entries, userId, allowedServerWalletIds = []) {
  if (!Array.isArray(entries)) return [];
  const currentUserId = String(userId || "");
  const allowed = new Set((Array.isArray(allowedServerWalletIds) ? allowedServerWalletIds : []).map(String));
  return entries.map(validateLocalWalletVaultEntry).filter(Boolean).filter(entry => {
    if (entry.ownerUserId) return Boolean(currentUserId && entry.ownerUserId === currentUserId);
    const serverWalletId = entry.serverWalletId || (entry.walletId.startsWith("wallet_") ? entry.walletId : "");
    return Boolean(serverWalletId && allowed.has(serverWalletId));
  });
}
