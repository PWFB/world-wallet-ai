import test from "node:test";
import assert from "node:assert/strict";
import { filterLocalWalletVaultForAccount, validateLocalWalletVaultEntry } from "./wallet-vault-storage.js";

const addressA = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const addressB = "0x0000000000000000000000000000000000000001";

function entry(overrides = {}) {
  return {
    walletId: "local-10000000001",
    serverWalletId: "",
    ownerUserId: "user-a",
    walletNumber: "10000000001",
    name: "Personal wallet",
    address: addressA,
    addresses: { ethereum: addressA, bnb: addressA, polygon: addressA },
    network: "ethereum",
    encryptedJson: JSON.stringify({ crypto: { cipher: "aes-128-ctr" } }),
    encryptedMnemonic: "encrypted-only",
    ...overrides,
  };
}

test("accepts and normalizes a valid encrypted local wallet record", () => {
  const result = validateLocalWalletVaultEntry(entry({ name: "  Main wallet  " }));
  assert.equal(result.name, "Main wallet");
  assert.equal(result.walletId, "local-10000000001");
  assert.deepEqual(result.addresses, { ethereum: addressA, bnb: addressA, polygon: addressA });
  assert.equal(result.encryptedMnemonic, "encrypted-only");
});

test("rejects malformed records before they reach wallet UI", () => {
  assert.equal(validateLocalWalletVaultEntry(null), null);
  assert.equal(validateLocalWalletVaultEntry({ ...entry(), walletId: "" }), null);
  assert.equal(validateLocalWalletVaultEntry({ ...entry(), address: "not-an-address" }), null);
  assert.equal(validateLocalWalletVaultEntry({ ...entry(), encryptedJson: "" }), null);
  assert.equal(validateLocalWalletVaultEntry({ ...entry(), ownerUserId: 42 }), null);
});

test("filters local wallets to the authenticated account", () => {
  const records = [
    entry(),
    entry({ walletId: "local-10000000002", ownerUserId: "user-b", address: addressB, addresses: { ethereum: addressB } }),
  ];
  const visible = filterLocalWalletVaultForAccount(records, "user-a", []);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].ownerUserId, "user-a");
});

test("legacy server wallet records require an ID in the authenticated wallet list", () => {
  const legacy = entry({ walletId: "wallet_server_123", serverWalletId: "", ownerUserId: "" });
  assert.equal(filterLocalWalletVaultForAccount([legacy], "user-a", []).length, 0);
  assert.equal(filterLocalWalletVaultForAccount([legacy], "user-a", ["wallet_server_123"]).length, 1);
});

test("an explicit different owner cannot be bypassed by an allowed server wallet ID", () => {
  const foreign = entry({ walletId: "wallet_server_123", serverWalletId: "wallet_server_123", ownerUserId: "user-b" });
  assert.equal(filterLocalWalletVaultForAccount([foreign], "user-a", ["wallet_server_123"]).length, 0);
});

test("does not accept unsupported network address fields", () => {
  const result = validateLocalWalletVaultEntry(entry({ addresses: { ethereum: addressA, unknown: "secret-looking-value" } }));
  assert.deepEqual(result.addresses, { ethereum: addressA });
});
