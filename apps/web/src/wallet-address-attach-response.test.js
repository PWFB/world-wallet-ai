import test from "node:test";
import assert from "node:assert/strict";
import { validateWalletAddressAttachResponse } from "./wallet-address-attach-response.js";

const walletId = "wallet_123";
const address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const response = (overrides = {}) => ({
  status: "connected",
  wallet_id: walletId,
  address: { network: "ethereum", address, ownership_verified: false },
  ...overrides,
});

test("accepts only the exact wallet, network, and public address attachment", () => {
  assert.deepEqual(
    validateWalletAddressAttachResponse(response(), walletId, "ethereum", address),
    { walletId, network: "ethereum", address, ownershipVerified: false },
  );
});

test("matches EVM addresses case-insensitively but preserves exact network scope", () => {
  assert.equal(
    validateWalletAddressAttachResponse(response(), walletId, "ethereum", address.toLowerCase()).ownershipVerified,
    false,
  );
  assert.throws(() => validateWalletAddressAttachResponse(response(), walletId, "bnb", address));
});

test("matches non-EVM addresses exactly", () => {
  const sol = "11111111111111111111111111111111";
  const data = { status: "connected", wallet_id: walletId, address: { network: "solana_mainnet", address: sol, ownership_verified: true } };
  assert.equal(validateWalletAddressAttachResponse(data, walletId, "solana_mainnet", sol).ownershipVerified, true);
  assert.throws(() => validateWalletAddressAttachResponse(data, walletId, "solana_mainnet", sol + "1"));
});

test("rejects malformed, incomplete, mismatched, or unconfirmed server responses", () => {
  for (const data of [
    null,
    [],
    {},
    response({ status: "saved" }),
    response({ wallet_id: "wallet_other" }),
    response({ address: { network: "bnb", address, ownership_verified: false } }),
    response({ address: { network: "ethereum", address: "0x0000000000000000000000000000000000000001", ownership_verified: false } }),
    response({ address: { network: "ethereum", address } }),
  ]) assert.throws(() => validateWalletAddressAttachResponse(data, walletId, "ethereum", address));
});
