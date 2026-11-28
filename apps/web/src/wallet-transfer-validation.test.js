import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateTransferDestination } from "./wallet-transfer-validation.js";

test("accepts EVM addresses only for supported EVM networks", () => {
  const address = "0x0000000000000000000000000000000000000001";
  for (const network of ["ethereum", "bnb", "polygon", "sepolia"]) assert.equal(validateTransferDestination(network, address), true);
  assert.equal(validateTransferDestination("solana_mainnet", address), false);
  assert.equal(validateTransferDestination("bitcoin", address), false);
});

test("accepts a valid-length Solana base58 public key and rejects EVM or malformed input", () => {
  const address = "11111111111111111111111111111111";
  assert.equal(validateTransferDestination("solana_mainnet", address), true);
  assert.equal(validateTransferDestination("solana_devnet", address), true);
  assert.equal(validateTransferDestination("solana_mainnet", "0x0000000000000000000000000000000000000001"), false);
  assert.equal(validateTransferDestination("solana_mainnet", "0OIl"), false);
});

test("accepts Bitcoin mainnet address forms and rejects testnet or malformed input", () => {
  assert.equal(validateTransferDestination("bitcoin", "1BoatSLRHtKNngkdXEeobR76b53LETtpyT"), true);
  assert.equal(validateTransferDestination("bitcoin", "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080"), true);
  assert.equal(validateTransferDestination("bitcoin", "tb1qexample"), false);
  assert.equal(validateTransferDestination("bitcoin", "0x0000000000000000000000000000000000000001"), false);
});

test("unknown networks and empty destinations fail closed", () => {
  assert.equal(validateTransferDestination("unknown", "0x0000000000000000000000000000000000000001"), false);
  assert.equal(validateTransferDestination("ethereum", ""), false);
  assert.equal(validateTransferDestination("", "11111111111111111111111111111111"), false);
});

test("Send and Withdraw use the selected network-specific destination validator", () => {
  const source = readFileSync(new URL("./FeaturePage.jsx", import.meta.url), "utf8");
  assert.match(source, /validateTransferDestination\(network, destination\)/);
  assert.doesNotMatch(source, /const destinationLooksValid = network === "bitcoin"/);
});
