import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validatePortfolioRefreshResponse } from "./portfolio-refresh-response.js";

const wallet = { wallet_id: "wallet-a" };
const assets = [
  { network: "ethereum", symbol: "ETH", balance: "0.25" },
  { network: "solana_mainnet", symbol: "SOL", available_balance: 0 },
];

test("accepts only chain updates matching the active wallet asset snapshot", () => {
  const result = validatePortfolioRefreshResponse({
    wallet,
    assets,
    updates: [
      { network: "ethereum", asset: "ETH", balance: 0.25 },
      { network: "solana_mainnet", asset: "SOL", balance: 0 },
      { network: "ethereum", asset: "USDT", balance: 12 },
      { network: "sepolia", asset: "ETH", balance: 1 },
    ],
  }, "wallet-a");
  assert.equal(result.updates.length, 2);
  assert.deepEqual(result.updates.map(item => item.network + ":" + item.asset), ["ethereum:ETH", "solana_mainnet:SOL"]);
  assert.equal(result.updates[1].balance, 0);
});

test("rejects refresh responses for a different wallet", () => {
  assert.throws(() => validatePortfolioRefreshResponse({
    wallet: { wallet_id: "wallet-b" }, assets, updates: [],
  }, "wallet-a"), /did not match the active wallet/);
});

test("rejects missing wallet or malformed snapshot containers", () => {
  assert.throws(() => validatePortfolioRefreshResponse({ assets, updates: [] }, "wallet-a"), /did not match/);
  assert.throws(() => validatePortfolioRefreshResponse({ wallet, assets: {}, updates: [] }, "wallet-a"), /omitted/);
});

test("ignores unknown networks, invalid balances, and mismatched snapshot balances", () => {
  const result = validatePortfolioRefreshResponse({
    wallet, assets, updates: [
      { network: "ethereum", asset: "ETH", balance: -1 },
      { network: "ethereum", asset: "ETH", balance: "NaN" },
      { network: "unsupported", asset: "ETH", balance: 0.25 },
      { network: "ethereum", asset: "ETH", balance: 0.5 },
      { network: "ethereum", asset: "", balance: 0.25 },
    ],
  }, "wallet-a");
  assert.deepEqual(result.updates, []);
});

test("portfolio refresh checks wallet binding and request generation before applying results", () => {
  const source = readFileSync(new URL("./FeaturePage.jsx", import.meta.url), "utf8");
  const start = source.indexOf("const refreshPortfolioBalances = async () =>");
  const end = source.indexOf('if (active === "Portfolio")', start);
  const flow = source.slice(start, end);
  assert.match(flow, /const requestedWalletId = activeWalletContextRef\.current/);
  assert.match(flow, /validatePortfolioRefreshResponse\(data, requestedWalletId\)/);
  assert.match(flow, /requestedWalletId === activeWalletContextRef\.current/);
  assert.match(flow, /pricedWalletId === requestedWalletId/);
  assert.match(flow, /if \(isCurrentRefresh\(\)\) setSyncMessage/);
  assert.match(flow, /generation === portfolioRefreshGenerationRef\.current/);
});
