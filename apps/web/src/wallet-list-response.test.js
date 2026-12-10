import test from "node:test";
import assert from "node:assert/strict";
import { validateWalletListResponse } from "./wallet-list-response.js";

test("resolves a single active flag when no explicit active ID is supplied", () => {
  const wallets = [{ id: "wallet-1" }, { id: "wallet-2", active: true }];
  assert.deepEqual(validateWalletListResponse({ wallets }), { wallets, activeWalletId: "wallet-2" });
});
test("uses a valid server active_wallet_id", () => {
  const wallets = [{ id: "wallet-1", active: false }, { id: "wallet-2" }];
  assert.equal(validateWalletListResponse({ wallets, active_wallet_id: "wallet-2" }).activeWalletId, "wallet-2");
});
test("accepts an empty wallet list as a valid empty state", () => {
  assert.deepEqual(validateWalletListResponse({ wallets: [] }), { wallets: [], activeWalletId: "" });
});
test("rejects malformed list envelopes and records", () => {
  for (const value of [null, [], {}, { wallets: null }, { wallets: [{}] }, { wallets: [null] }]) assert.throws(() => validateWalletListResponse(value));
});
test("rejects duplicate IDs and active wallet IDs outside the returned list", () => {
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "w1" }, { id: "w1" }] }), /duplicate wallet ID/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "w1" }], active_wallet_id: "w2" }), /not present/);
});
test("rejects conflicting active wallet markers", () => {
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "w1", active: true }, { id: "w2", active: true }] }), /conflicting active wallets/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "w1", active: true }, { id: "w2", active: false }], active_wallet_id: "w2" }), /conflicting active wallet selections/);
});
