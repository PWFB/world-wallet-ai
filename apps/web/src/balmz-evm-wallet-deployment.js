import { Contract, ContractFactory, formatEther, keccak256, parseEther } from "ethers";

// A preflight is valid only when created by this module instance. The WeakMap
// prevents callers from fabricating or replacing the transaction after review.
const PREFLIGHTS = new WeakMap();

export const BALMZ_APPROVED_EVM_DEPLOYER = "0xbbdb482ae0895e496676ec84501d2945a404ff2c";

const CHAIN_CONFIG = Object.freeze({
  1: Object.freeze({
    network: "ethereum",
    label: "Ethereum Mainnet",
    nativeSymbol: "ETH",
    expectedSupply: parseEther("11000000000"),
    expectedLiquidBalance: parseEther("10000000000"),
    expectedReserve: parseEther("1000000000"),
    hasVesting: true,
  }),
  56: Object.freeze({
    network: "bnb",
    label: "BNB Chain Mainnet",
    nativeSymbol: "BNB",
    expectedSupply: parseEther("10000000000"),
    expectedLiquidBalance: parseEther("10000000000"),
    expectedReserve: 0n,
    hasVesting: false,
  }),
});

function assertArtifact(artifact) {
  if (!artifact || !Array.isArray(artifact.abi) || typeof artifact.bytecode !== "string" ||
      !/^0x[0-9a-f]+$/i.test(artifact.bytecode) || artifact.bytecode.length < 10) {
    throw new Error("A compiled, reviewed BALMZ token artifact is required. No wallet request was made.");
  }
}

function configForChain(chainId) {
  const config = CHAIN_CONFIG[Number(chainId)];
  if (!config) throw new Error("BALMZ wallet deployment supports Ethereum Mainnet (1) and BNB Chain Mainnet (56) only.");
  return config;
}

/**
 * Read-only wallet preflight. It never requests a signature or sends a transaction.
 * Call this before presenting the final deployment confirmation to the owner.
 */
export async function prepareBalmzEvmWalletDeployment({ provider, artifact }) {
  assertArtifact(artifact);
  if (!provider?.request) throw new Error("Connect the designated OKX EVM wallet first.");

  const browserProvider = new (await import("ethers")).BrowserProvider(provider);
  const network = await browserProvider.getNetwork();
  const config = configForChain(network.chainId);
  const signer = await browserProvider.getSigner();
  const signerAddress = await signer.getAddress();
  if (signerAddress.toLowerCase() !== BALMZ_APPROVED_EVM_DEPLOYER) {
    throw new Error("Connected wallet does not match the reviewed BALMZ EVM deployer. No transaction was requested.");
  }

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const request = await factory.getDeployTransaction();
  const estimatedGas = await browserProvider.estimateGas({ ...request, from: signerAddress });
  const feeData = await browserProvider.getFeeData();
  const unitPrice = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (unitPrice == null || unitPrice <= 0n) throw new Error("The selected RPC did not return a usable gas price.");
  const gasLimit = (estimatedGas * 120n + 99n) / 100n;
  const estimatedMaximumCost = gasLimit * unitPrice;
  const nativeBalance = await browserProvider.getBalance(signerAddress);
  if (nativeBalance < estimatedMaximumCost) {
    throw new Error("The approved wallet does not have enough " + config.nativeSymbol + " for the buffered deployment estimate.");
  }

  const transaction = Object.freeze({ ...request, chainId: network.chainId, gasLimit, ...(feeData.maxFeePerGas ? { maxFeePerGas: feeData.maxFeePerGas, maxPriorityFeePerGas: feeData.maxPriorityFeePerGas } : { gasPrice: feeData.gasPrice }) });
  const result = Object.freeze({
    chainId: Number(network.chainId),
    network: config.network,
    networkLabel: config.label,
    signerAddress,
    tokenName: "BALMZ Token",
    tokenSymbol: "BALMZ",
    decimals: 18,
    expectedSupply: config.expectedSupply.toString(),
    expectedLiquidBalance: config.expectedLiquidBalance.toString(),
    expectedReserve: config.expectedReserve.toString(),
    hasVesting: config.hasVesting,
    estimatedGas: estimatedGas.toString(),
    gasLimit: gasLimit.toString(),
    gasPriceWei: unitPrice.toString(),
    estimatedMaximumCost: estimatedMaximumCost.toString(),
    nativeBalance: nativeBalance.toString(),
    transaction,
  });
  PREFLIGHTS.set(result, Object.freeze({
    artifactHash: keccak256(artifact.bytecode),
    transactionData: request.data,
    transaction,
    chainId: Number(network.chainId),
    signerAddress: signerAddress.toLowerCase(),
  }));
  return result;
}

/**
 * Owner-confirmed wallet submission. The wallet displays and signs the deployment.
 * The function verifies the finalized receipt and deployed contract state before returning.
 */
export async function submitBalmzEvmWalletDeployment({ provider, artifact, preflight, ownerConfirmed = false }) {
  if (!ownerConfirmed) throw new Error("Explicit owner confirmation is required before requesting the deployment signature.");
  assertArtifact(artifact);
  if (!provider?.request || !preflight || typeof preflight !== "object") throw new Error("A fresh successful wallet preflight is required.");
  const trustedPreflight = PREFLIGHTS.get(preflight);
  if (!trustedPreflight) throw new Error("Preflight is missing, expired, or was modified outside this module. Run the read-only preflight again.");
  if (trustedPreflight.artifactHash !== keccak256(artifact.bytecode)) {
    throw new Error("Compiled artifact changed after preflight. Run the read-only preflight again.");
  }

  const { BrowserProvider } = await import("ethers");
  const browserProvider = new BrowserProvider(provider);
  const network = await browserProvider.getNetwork();
  const config = configForChain(network.chainId);
  if (Number(network.chainId) !== trustedPreflight.chainId || Number(network.chainId) !== preflight.chainId) throw new Error("Wallet network changed after preflight. Re-run preflight.");
  const signer = await browserProvider.getSigner();
  const signerAddress = await signer.getAddress();
  if (signerAddress.toLowerCase() !== BALMZ_APPROVED_EVM_DEPLOYER ||
      signerAddress.toLowerCase() !== preflight.signerAddress.toLowerCase() ||
      signerAddress.toLowerCase() !== trustedPreflight.signerAddress) {
    throw new Error("Wallet account changed after preflight. Reconnect the approved deployer.");
  }

  // Rebuild and validate the creation payload at submission time. Never use a
  // transaction object supplied by the UI or caller as the source of truth.
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const freshRequest = await factory.getDeployTransaction();
  if (freshRequest.to != null || freshRequest.data !== trustedPreflight.transactionData ||
      freshRequest.data !== trustedPreflight.transaction.data) {
    throw new Error("Deployment bytecode or transaction target changed after preflight. No wallet request was made.");
  }
  const freshGas = await browserProvider.estimateGas({ ...freshRequest, from: signerAddress });
  const feeData = await browserProvider.getFeeData();
  const unitPrice = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (unitPrice == null || unitPrice <= 0n) throw new Error("The selected RPC did not return a usable gas price.");
  const gasLimit = (freshGas * 120n + 99n) / 100n;
  const maximumCost = gasLimit * unitPrice;
  if (await browserProvider.getBalance(signerAddress) < maximumCost) {
    throw new Error("The approved wallet no longer has enough native currency for the buffered deployment estimate.");
  }
  const transaction = {
    ...freshRequest,
    chainId: network.chainId,
    gasLimit,
    ...(feeData.maxFeePerGas ? { maxFeePerGas: feeData.maxFeePerGas, maxPriorityFeePerGas: feeData.maxPriorityFeePerGas } : { gasPrice: feeData.gasPrice }),
  };
  const tx = await signer.sendTransaction(transaction);
  const receipt = await tx.wait(2);
  if (!receipt || receipt.status !== 1 || !receipt.contractAddress) {
    throw new Error("Deployment did not produce a successful contract-creation receipt.");
  }

  const token = new Contract(receipt.contractAddress, artifact.abi, browserProvider);
  const [name, symbol, decimals, totalSupply, liquidBalance, reserveAddress, reserveMinted] = await Promise.all([
    token.name(), token.symbol(), token.decimals(), token.totalSupply(),
    token.balanceOf(signerAddress), token.RESERVE_VESTING_WALLET(), token.RESERVE_MINTED_SUPPLY(),
  ]);
  if (name !== "BALMZ Token" || symbol !== "BALMZ" || Number(decimals) !== 18 ||
      totalSupply !== config.expectedSupply || liquidBalance !== config.expectedLiquidBalance ||
      reserveMinted !== config.expectedReserve) {
    throw new Error("Deployed token state does not match the approved BALMZ allocation. Preserve the receipt for investigation; do not configure this address in production.");
  }

  let vestingAddress = "";
  if (config.hasVesting) {
    if (reserveAddress === "0x0000000000000000000000000000000000000000") {
      throw new Error("Ethereum deployment is missing its required reserve vesting contract.");
    }
    const vestingAbi = [
      "function token() view returns (address)",
      "function beneficiary() view returns (address)",
      "function totalAllocation() view returns (uint256)",
      "function released() view returns (uint256)",
      "function cliffTimestamp() view returns (uint256)",
      "function startTimestamp() view returns (uint256)",
      "function vestingEndTimestamp() view returns (uint256)",
    ];
    const vesting = new Contract(reserveAddress, vestingAbi, browserProvider);
    const [vestingToken, beneficiary, allocation, released, cliff, start, end, vestingBalance] = await Promise.all([
      vesting.token(), vesting.beneficiary(), vesting.totalAllocation(), vesting.released(),
      vesting.cliffTimestamp(), vesting.startTimestamp(), vesting.vestingEndTimestamp(),
      token.balanceOf(reserveAddress),
    ]);
    if (vestingToken.toLowerCase() !== receipt.contractAddress.toLowerCase() ||
        beneficiary.toLowerCase() !== BALMZ_APPROVED_EVM_DEPLOYER ||
        allocation !== config.expectedReserve || released !== 0n || vestingBalance !== config.expectedReserve ||
        cliff - start !== 365n * 24n * 60n * 60n || end - cliff !== 1095n * 24n * 60n * 60n) {
      throw new Error("Ethereum reserve vesting verification failed. Preserve the receipt; do not configure this address in production.");
    }
    vestingAddress = reserveAddress;
  } else if (reserveAddress !== "0x0000000000000000000000000000000000000000") {
    throw new Error("BNB deployment unexpectedly reports an Ethereum reserve vesting contract.");
  }

  return Object.freeze({
    network: config.network,
    chainId: Number(network.chainId),
    tokenAddress: receipt.contractAddress,
    vestingAddress,
    transactionHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    confirmations: receipt.confirmations,
    deployer: signerAddress,
    tokenName: name,
    tokenSymbol: symbol,
    decimals: Number(decimals),
    totalSupply: formatEther(totalSupply),
    liquidBalance: formatEther(liquidBalance),
    reserveAllocation: formatEther(reserveMinted),
    stateVerified: true,
    independentRpcVerification: false,
  });
}
