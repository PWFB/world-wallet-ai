import test from "node:test";
import assert from "node:assert/strict";
import {
  BALMZ_ETHEREUM_CONTRACT,
  BALMZ_WETH_FEE,
  BALMZ_WETH_UNISWAP_V3_POOL,
  UNISWAP_V3_QUOTER_V2,
  WETH_ETHEREUM_CONTRACT,
  getBalmzEthereumQuote,
  isSupportedBalmzConvertPair,
} from "./balmz-convert.js";

const makeMockEnvironment = ({ chainId = 1n, liquidity = 123456n, quoteOut = 250000000000000000n } = {}) => {
  let quoteCalls = 0;
  const provider = {
    getNetwork: async () => ({ chainId }),
    getCode: async () => "0x60006000",
    getBlockNumber: async () => 26_600_123,
    destroy() {},
  };
  const pool = {
    token0: async () => BALMZ_ETHEREUM_CONTRACT,
    token1: async () => WETH_ETHEREUM_CONTRACT,
    fee: async () => BALMZ_WETH_FEE,
    liquidity: async () => liquidity,
    slot0: async () => ({ sqrtPriceX96: 1n }),
  };
  const balmzToken = { balanceOf: async () => 1000n * 10n ** 18n };
  const wethToken = { balanceOf: async () => 1n * 10n ** 18n };
  const quoter = {
    quoteExactInputSingle: {
      staticCall: async () => {
        quoteCalls += 1;
        return { amountOut: quoteOut, gasEstimate: 123456n };
      },
    },
  };
  return {
    provider,
    pool,
    quoter,
    get quoteCalls() { return quoteCalls; },
    providerFactory: () => provider,
    contractFactory: address => {
      if (address === BALMZ_WETH_UNISWAP_V3_POOL) return pool;
      if (address === BALMZ_ETHEREUM_CONTRACT) return balmzToken;
      if (address === WETH_ETHEREUM_CONTRACT) return wethToken;
      if (address === UNISWAP_V3_QUOTER_V2) return quoter;
      throw new Error("Unexpected contract");
    },
  };
};

test("only supports the direct Ethereum Mainnet BALMZ/ETH pair", () => {
  assert.equal(isSupportedBalmzConvertPair("BALMZ", "ETH"), true);
  assert.equal(isSupportedBalmzConvertPair("ETH", "BALMZ"), true);
  assert.equal(isSupportedBalmzConvertPair("BALMZ", "USDT"), false);
  assert.equal(isSupportedBalmzConvertPair("BALMZ", "BALMZ"), false);
});

test("rejects unsupported pairs before creating an RPC provider", async () => {
  let providerCreated = false;
  await assert.rejects(
    getBalmzEthereumQuote({
      amount: "1",
      fromSymbol: "BALMZ",
      toSymbol: "USDT",
      providerFactory: () => { providerCreated = true; throw new Error("should not run"); },
    }),
    error => error.code === "UNSUPPORTED_PAIR"
  );
  assert.equal(providerCreated, false);
});

test("rejects zero, negative and over-precision amounts", async () => {
  const env = makeMockEnvironment();
  for (const amount of ["0", "-1", "1.0000000000000000001", "not-a-number"]) {
    await assert.rejects(
      getBalmzEthereumQuote({
        amount,
        fromSymbol: "BALMZ",
        toSymbol: "ETH",
        providerFactory: env.providerFactory,
        contractFactory: env.contractFactory,
      }),
      error => error.code === "INVALID_AMOUNT"
    );
  }
  assert.equal(env.quoteCalls, 0);
});

test("rejects an RPC provider that is not Ethereum Mainnet", async () => {
  const env = makeMockEnvironment({ chainId: 11155111n });
  await assert.rejects(
    getBalmzEthereumQuote({
      amount: "1",
      fromSymbol: "BALMZ",
      toSymbol: "ETH",
      providerFactory: env.providerFactory,
      contractFactory: env.contractFactory,
    }),
    error => error.code === "WRONG_NETWORK"
  );
  assert.equal(env.quoteCalls, 0);
});

test("fetches a read-only quote and returns exact decimal output plus block metadata", async () => {
  const env = makeMockEnvironment();
  const quote = await getBalmzEthereumQuote({
    amount: "1.25",
    fromSymbol: "BALMZ",
    toSymbol: "ETH",
    providerFactory: env.providerFactory,
    contractFactory: env.contractFactory,
  });

  assert.equal(quote.chainId, 1);
  assert.equal(quote.blockNumber, 26_600_123);
  assert.equal(quote.fromSymbol, "BALMZ");
  assert.equal(quote.toSymbol, "ETH");
  assert.equal(quote.amountIn, "1.25");
  assert.equal(quote.amountOut, "0.25");
  assert.equal(quote.gasEstimate, "123456");
  assert.equal(quote.balmzPoolBalance, "1000.0");
  assert.equal(quote.wethPoolBalance, "1.0");
  assert.equal(quote.feeTier, 500);
  assert.equal(quote.executionEnabled, false);
  assert.equal(quote.quoteType, "read_only_onchain");
  assert.equal(env.quoteCalls, 1);
});

test("does not request a quote when the pool has no active liquidity", async () => {
  const env = makeMockEnvironment({ liquidity: 0n });
  await assert.rejects(
    getBalmzEthereumQuote({
      amount: "1",
      fromSymbol: "ETH",
      toSymbol: "BALMZ",
      providerFactory: env.providerFactory,
      contractFactory: env.contractFactory,
    }),
    error => error.code === "NO_ACTIVE_LIQUIDITY"
  );
  assert.equal(env.quoteCalls, 0);
});

test("fails closed when the pool does not contain the configured token contracts", async () => {
  const env = makeMockEnvironment();
  env.pool.token0 = async () => "0x0000000000000000000000000000000000000001";
  await assert.rejects(
    getBalmzEthereumQuote({
      amount: "1",
      fromSymbol: "ETH",
      toSymbol: "BALMZ",
      providerFactory: env.providerFactory,
      contractFactory: env.contractFactory,
    }),
    error => error.code === "POOL_IDENTITY_MISMATCH"
  );
  assert.equal(env.quoteCalls, 0);
});
