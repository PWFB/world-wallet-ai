import test from "node:test";
import assert from "node:assert/strict";
import { validateWalletCreateResponse } from "./wallet-create-response.js";

const valid = { wallet: { id: "wallet_123", name: "Explorer wallet", wallet_number: "10000000001", active: true } };

test("accepts canonical active wallet creation response", () => {
  assert.deepEqual(validateWalletCreateResponse(valid, "Explorer wallet"), {
    id: "wallet_123", walletNumber: "10000000001", name: "Explorer wallet", active: true,
  });
});

test("rejects absent, malformed, or array responses", () => {
  assert.throws(() => validateWalletCreateResponse(null), /invalid wallet creation response/);
  assert.throws(() => validateWalletCreateResponse([]), /invalid wallet creation response/);
  assert.throws(() => validateWalletCreateResponse({ wallets: [] }), /invalid wallet creation response/);
});

test("rejects missing server wallet identifiers", () => {
  assert.throws(() => validateWalletCreateResponse({ wallet: { ...valid.wallet, id: "" } }), /valid wallet ID/);
});

test("requires the canonical 11-digit wallet number", () => {
  for (const wallet_number of ["", "123", "123456789012", "not-a-number"]) {
    assert.throws(() => validateWalletCreateResponse({ wallet: { ...valid.wallet, wallet_number } }), /11-digit wallet ID number/);
  }
});

test("rejects a mismatched wallet name or unconfirmed active state", () => {
  assert.throws(() => validateWalletCreateResponse(valid, "Different wallet"), /does not match/);
  assert.throws(() => validateWalletCreateResponse({ wallet: { ...valid.wallet, active: false } }), /did not confirm.*active/);
});
