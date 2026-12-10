import test from "node:test";
import assert from "node:assert/strict";
import { validateWalletActivationResponse } from "./wallet-activation-response.js";

const valid = {
  wallet: { id: "wallet-123", name: "Primary", wallet_number: "12345678901", active: true },
};

test("accepts exact confirmed active wallet response", () => {
  assert.deepEqual(validateWalletActivationResponse(valid, "wallet-123"), {
    id: "wallet-123", name: "Primary", walletNumber: "12345678901", active: true,
  });
});

test("rejects a response for a different wallet", () => {
  assert.throws(() => validateWalletActivationResponse(valid, "wallet-456"), /did not confirm/);
});

test("rejects missing, malformed, or inactive wallet responses", () => {
  for (const value of [null, {}, { wallet: [] }, { wallet: { ...valid.wallet, active: false } },
    { wallet: { ...valid.wallet, wallet_number: "1234" } },
    { wallet: { ...valid.wallet, name: "" } }]) {
    assert.throws(() => validateWalletActivationResponse(value, "wallet-123"), /did not confirm/);
  }
});
