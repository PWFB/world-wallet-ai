import { Contract, JsonRpcProvider, formatUnits, parseUnits } from "ethers";

export const BALMZ_ETHEREUM_CONTRACT = "0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40";
export const WETH_ETHEREUM_CONTRACT = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
export const BALMZ_WETH_UNISWAP_V3_POOL = "0xf6cf77729Aa6aa3ea45216Ed84D7D48aA6b939e9";
export const UNISWAP_V3_QUOTER_V2 = "0x61fFE014bA17989E743c5F6cB21bF9697530B21e";
export const BALMZ_WETH_FEE = 500;
export const ETHEREUM_MAINNET_CHAIN_ID = 1n;

const DEFAULT_ETHEREUM_RPC_URL =
  import.meta.env?.VITE_ETHEREUM_RPC_URL || "https://ethereum-rpc.publicnode.com";

const POOL_ABI = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function fee() view returns (uint24)",
  "function liquidity() view returns (uint128)",
  "function slot0() view returns (uint160 sqrtPriceX96,int24 tick,uint16 observationIndex,uint16 observationCardinality,uint16 observationCardinalityNext,uint8 feeProtocol,bool unlocked)",
];

const ERC20_ABI = [
  "function balanceOf(address account) view returns (uint256)",
];

const QUOTER_V2_ABI = [
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)",
];

const SUPPORTED_SYMBOLS = new Set(["BALMZ", "ETH"]);

function makeError(code, message) {
  const error = new Error(message);
  error.code = code;
  error.isBalmzQuoteError = true;
  return error;
}

export function isSupportedBalmzConvertPair(fromSymbol, toSymbol) {
  const from = String(fromSymbol || "").trim().toUpperCase();
  const to = String(toSymbol || "").trim().toUpperCase();
  return from !== to && SUPPORTED_SYMBOLS.has(from) && SUPPORTED_SYMBOLS.has(to);
}

function tokenAddressFor(symbol) {
  return String(symbol).toUpperCase() === "BALMZ"
    ? BALMZ_ETHEREUM_CONTRACT
    : WETH_ETHEREUM_CONTRACT;
}

function readTupleValue(tuple, name, index) {
  return tuple?.[name] ?? tuple?.[index];
}

/**
 * Fetches a read-only Uniswap v3 QuoterV2 result for the known BALMZ/WETH pool.
 * ETH is represented by WETH for quoting; this function never connects a wallet,
 * requests an approval, builds a transaction, or broadcasts a transaction.
 */
export async function getBalmzEthereumQuote({
  amount,
  fromSymbol,
  toSymbol,
  rpcUrl = DEFAULT_ETHEREUM_RPC_URL,
  providerFactory = url => new JsonRpcProvider(url, 1),
  contractFactory = (address, abi, provider) => new Contract(address, abi, provider),
} = {}) {
  const from = String(fromSymbol || "").trim().toUpperCase();
  const to = String(toSymbol || "").trim().toUpperCase();

  if (!isSupportedBalmzConvertPair(from, to)) {
    throw makeError(
      "UNSUPPORTED_PAIR",
      "Only BALMZ ↔ ETH (through the Ethereum Mainnet BALMZ/WETH pool) is configured for live quotes."
    );
  }

  if (typeof amount !== "string" && typeof amount !== "number") {
    throw makeError("INVALID_AMOUNT", "Enter a valid amount before requesting a quote.");
  }

  let amountIn;
  try {
    amountIn = parseUnits(String(amount).trim(), 18);
  } catch {
    throw makeError("INVALID_AMOUNT", "Enter a positive amount with no more than 18 decimal places.");
  }
  if (amountIn <= 0n) {
    throw makeError("INVALID_AMOUNT", "Enter an amount greater than zero.");
  }

  if (!String(rpcUrl || "").startsWith("https://")) {
    throw makeError("RPC_NOT_CONFIGURED", "A secure Ethereum Mainnet read-only RPC endpoint is not configured.");
  }

  const provider = providerFactory(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (BigInt(network.chainId) !== ETHEREUM_MAINNET_CHAIN_ID) {
      throw makeError("WRONG_NETWORK", "The quote provider did not return Ethereum Mainnet (chain ID 1).");
    }

    const pool = contractFactory(BALMZ_WETH_UNISWAP_V3_POOL, POOL_ABI, provider);
    const balmzToken = contractFactory(BALMZ_ETHEREUM_CONTRACT, ERC20_ABI, provider);
    const wethToken = contractFactory(WETH_ETHEREUM_CONTRACT, ERC20_ABI, provider);
    const quoter = contractFactory(UNISWAP_V3_QUOTER_V2, QUOTER_V2_ABI, provider);
    const [token0, token1, fee, liquidity, slot0, balmzPoolBalance, wethPoolBalance, balmzCode, wethCode, poolCode, quoterCode] =
      await Promise.all([
        pool.token0(),
        pool.token1(),
        pool.fee(),
        pool.liquidity(),
        pool.slot0(),
        balmzToken.balanceOf(BALMZ_WETH_UNISWAP_V3_POOL),
        wethToken.balanceOf(BALMZ_WETH_UNISWAP_V3_POOL),
        provider.getCode(BALMZ_ETHEREUM_CONTRACT),
        provider.getCode(WETH_ETHEREUM_CONTRACT),
        provider.getCode(BALMZ_WETH_UNISWAP_V3_POOL),
        provider.getCode(UNISWAP_V3_QUOTER_V2),
      ]);

    const expectedTokens = new Set([
      BALMZ_ETHEREUM_CONTRACT.toLowerCase(),
      WETH_ETHEREUM_CONTRACT.toLowerCase(),
    ]);
    if (
      !expectedTokens.has(String(token0).toLowerCase()) ||
      !expectedTokens.has(String(token1).toLowerCase()) ||
      String(token0).toLowerCase() === String(token1).toLowerCase()
    ) {
      throw makeError("POOL_IDENTITY_MISMATCH", "The pool contract does not contain the expected BALMZ and WETH token pair.");
    }
    if (Number(fee) !== BALMZ_WETH_FEE) {
      throw makeError("POOL_FEE_MISMATCH", "The pool fee does not match the configured 0.05% BALMZ/WETH pool.");
    }
    if ([balmzCode, wethCode, poolCode, quoterCode].some(code => !code || code === "0x" || code === "0x0")) {
      throw makeError("CONTRACT_NOT_FOUND", "One or more verified Ethereum Mainnet contracts could not be found.");
    }

    const activeLiquidity = BigInt(liquidity);
    const balmzBalance = BigInt(balmzPoolBalance);
    const wethBalance = BigInt(wethPoolBalance);
    const sqrtPriceX96 = BigInt(readTupleValue(slot0, "sqrtPriceX96", 0) ?? 0);
    if (activeLiquidity <= 0n || sqrtPriceX96 <= 0n || balmzBalance <= 0n || wethBalance <= 0n) {
      throw makeError("NO_ACTIVE_LIQUIDITY", "The BALMZ/WETH pool currently has no active two-sided liquidity for a quote.");
    }

    const tokenIn = tokenAddressFor(from);
    const tokenOut = tokenAddressFor(to);
    const quoteResult = await quoter.quoteExactInputSingle.staticCall({
      tokenIn,
      tokenOut,
      amountIn,
      fee: BALMZ_WETH_FEE,
      sqrtPriceLimitX96: 0,
    });

    const amountOut = BigInt(readTupleValue(quoteResult, "amountOut", 0) ?? 0);
    const gasEstimate = BigInt(readTupleValue(quoteResult, "gasEstimate", 3) ?? 0);
    if (amountOut <= 0n) {
      throw makeError("ZERO_OUTPUT", "The Uniswap quote returned zero output for this amount.");
    }

    const blockNumber = await provider.getBlockNumber();
    return {
      chainId: 1,
      blockNumber,
      fromSymbol: from,
      toSymbol: to,
      tokenIn,
      tokenOut,
      amountIn: String(amount).trim(),
      amountOut: formatUnits(amountOut, 18),
      amountOutRaw: amountOut.toString(),
      gasEstimate: gasEstimate.toString(),
      activeLiquidity: activeLiquidity.toString(),
      balmzPoolBalance: formatUnits(balmzBalance, 18),
      wethPoolBalance: formatUnits(wethBalance, 18),
      feeTier: BALMZ_WETH_FEE,
      poolAddress: BALMZ_WETH_UNISWAP_V3_POOL,
      quoterAddress: UNISWAP_V3_QUOTER_V2,
      quotedAt: new Date().toISOString(),
      quoteValidUntil: new Date(Date.now() + 15_000).toISOString(),
      quoteType: "read_only_onchain",
      executionEnabled: false,
    };
  } catch (error) {
    if (error?.isBalmzQuoteError) throw error;
    const message = String(error?.shortMessage || error?.reason || error?.message || "");
    if (/insufficient liquidity|no liquidity|transaction reverted|execution reverted/i.test(message)) {
      throw makeError("NO_EXECUTABLE_QUOTE", "Uniswap could not simulate this amount against the current BALMZ/WETH liquidity. No swap was submitted.");
    }
    throw makeError("QUOTE_UNAVAILABLE", "The Ethereum Mainnet quote could not be retrieved. Check the RPC connection and retry. No transaction was submitted.");
  } finally {
    provider.destroy?.();
  }
}
