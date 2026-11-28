import test from "node:test";
import assert from "node:assert/strict";
import { validateWalletAddressBalanceResponse } from "./wallet-address-balance.js";

const expected = {
  walletId: "wallet_123",
  network: "ethereum",
  address: "0xAa11111111111111111111111111111111111111",
  ownershipVerified: true,
};

function response(overrides = {}) {
  return {
    wallet_id: "wallet_123",
    network: "ethereum",
    address: expected.address,
    asset: "ETH",
    balance: "0.0001",
    read_only: true,
    ownership_verified: true,
    spend_eligible: true,
    balance_scope: "verified_wallet",
    synced_at: "2026-11-28T21:00:00Z",
    ...overrides,
  };
}

test("accepts a correctly bound, ownership-verified EVM balance", () => {
  const result = validateWalletAddressBalanceResponse(response(), expected);
  assert.equal(result.balance, 0.0001);
  assert.equal(result.asset, "ETH");
  assert.equal(result.ownershipVerified, true);
  assert.equal(result.spendEligible, true);
});

test("matches EVM addresses case-insensitively", () => {
  const result = validateWalletAddressBalanceResponse(
    response({ address: expected.address.toLowerCase() }),
    expected,
  );
  assert.equal(result.balance, 0.0001);
});

test("rejects a response for another wallet, network, or address", () => {
  for (const overrides of [
    { wallet_id: "wallet_other" },
    { network: "bnb" },
    { address: "0x2222222222222222222222222222222222222222" },
  ]) {
    assert.throws(
      () => validateWalletAddressBalanceResponse(response(overrides), expected),
      /did not match/,
    );
  }
});

test("rejects invalid values and never interprets missing data as zero", () => {
  for (const overrides of [
    { balance: null },
    { balance: "not-a-number" },
    { balance: -1 },
    { balance: "Infinity" },
    { asset: "" },
  ]) {
    assert.throws(() => validateWalletAddressBalanceResponse(response(overrides), expected));
  }
});

test("rejects ownership and read-only metadata mismatches", () => {
  for (const overrides of [
    { read_only: false },
    { ownership_verified: false, balance_scope: "public_address_preview" },
    { balance_scope: "public_address_preview" },
    { spend_eligible: false },
  ]) {
    assert.throws(() => validateWalletAddressBalanceResponse(response(overrides), expected));
  }
});

test("accepts an explicitly public, unverified zero balance without calling it verified", () => {
  const result = validateWalletAddressBalanceResponse(response({
    balance: 0,
    ownership_verified: false,
    spend_eligible: false,
    balance_scope: "public_address_preview",
  }), { ...expected, ownershipVerified: false });
  assert.equal(result.balance, 0);
  assert.equal(result.ownershipVerified, false);
  assert.equal(result.spendEligible, false);
});

test("rejects a non-EVM address mismatch exactly", () => {
  const resultExpected = { walletId: "wallet_123", network: "solana_mainnet", address: "SolanaAddress1", ownershipVerified: false };
  const valid = {
    wallet_id: "wallet_123", network: "solana_mainnet", address: "SolanaAddress1",
    asset: "SOL", balance: 0, read_only: true, ownership_verified: false,
    spend_eligible: false, balance_scope: "public_address_preview",
  };
  assert.equal(validateWalletAddressBalanceResponse(valid, resultExpected).balance, 0);
  assert.throws(() => validateWalletAddressBalanceResponse({ ...valid, address: "solanaaddress1" }, resultExpected), /did not match/);
});
