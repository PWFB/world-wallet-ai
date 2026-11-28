const EVM_NETWORKS = new Set(["ethereum", "bnb", "polygon", "sepolia"]);
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function isSolanaPublicKey(value) {
  const address = String(value || "").trim();
  if (!address || address.length < 32 || address.length > 44) return false;
  let decoded = 0n;
  for (const character of address) {
    const digit = BASE58.indexOf(character);
    if (digit < 0) return false;
    decoded = decoded * 58n + BigInt(digit);
  }
  let bytes = 0;
  while (decoded > 0n) { bytes += 1; decoded >>= 8n; }
  for (const character of address) {
    if (character !== "1") break;
    bytes += 1;
  }
  return bytes === 32;
}

function isBitcoinMainnetAddress(value) {
  const address = String(value || "").trim();
  if (/^(bc1)[ac-hj-np-z02-9]{11,71}$/i.test(address)) return true;
  return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(address);
}

export function validateTransferDestination(network, value) {
  const address = String(value || "").trim();
  if (!address) return false;
  if (EVM_NETWORKS.has(network)) return /^0x[a-fA-F0-9]{40}$/.test(address);
  if (network === "bitcoin") return isBitcoinMainnetAddress(address);
  if (network === "solana_mainnet" || network === "solana_devnet") return isSolanaPublicKey(address);
  return false;
}
