const hre = require("hardhat");

const APPROVED_DEPLOYER = "0xbbdb482ae0895e496676ec84501d2945a404ff2c";
const TEN_BILLION = hre.ethers.parseEther("10000000000");
const ONE_BILLION = hre.ethers.parseEther("1000000000");

const NETWORKS = {
  "1": {
    label: "Ethereum Mainnet",
    nativeSymbol: "ETH",
    expectedSupply: TEN_BILLION + ONE_BILLION,
    reserveSupply: ONE_BILLION,
  },
  "56": {
    label: "BNB Chain Mainnet",
    nativeSymbol: "BNB",
    expectedSupply: TEN_BILLION,
    reserveSupply: 0n,
  },
};

function formatNative(value) {
  return hre.ethers.formatEther(value);
}

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  const chainId = network.chainId.toString();
  const target = NETWORKS[chainId];

  if (!target) {
    throw new Error(
      "Preflight supports Ethereum Mainnet (1) and BNB Chain Mainnet (56) only. Detected chain ID: " +
        chainId
    );
  }

  const [signer] = await hre.ethers.getSigners();
  if (!signer) {
    throw new Error("No deployer configured. Set DEPLOYER_PRIVATE_KEY locally.");
  }
  if (signer.address.toLowerCase() !== APPROVED_DEPLOYER) {
    throw new Error("Configured signer does not match the reviewed BALMZ deployer address.");
  }

  const provider = hre.ethers.provider;
  const balance = await provider.getBalance(signer.address);
  const feeData = await provider.getFeeData();
  const unitPrice = feeData.maxFeePerGas ?? feeData.gasPrice;

  if (unitPrice == null || unitPrice <= 0n) {
    throw new Error("RPC did not provide a usable gas price. No deployment was attempted.");
  }

  const factory = await hre.ethers.getContractFactory("BalmzToken", signer);
  const deployTransaction = await factory.getDeployTransaction();
  const estimatedGas = await provider.estimateGas({
    ...deployTransaction,
    from: signer.address,
  });
  const gasLimitWithBuffer = (estimatedGas * 120n + 99n) / 100n;
  const estimatedMaximumCost = gasLimitWithBuffer * unitPrice;

  console.log("BALMZ EVM deployment preflight — READ ONLY");
  console.log("Network:", target.label);
  console.log("Chain ID:", chainId);
  console.log("Signer:", signer.address);
  console.log("Signer matches reviewed deployer: yes");
  console.log("Expected token supply:", formatNative(target.expectedSupply), "BALMZ");
  console.log("Reserve allocation:", formatNative(target.reserveSupply), "BALMZ");
  console.log("Native balance:", formatNative(balance), target.nativeSymbol);
  console.log("Estimated gas:", estimatedGas.toString());
  console.log("Gas limit with 20% buffer:", gasLimitWithBuffer.toString());
  console.log("Gas price used:", unitPrice.toString(), "wei");
  console.log(
    "Estimated maximum deployment cost:",
    formatNative(estimatedMaximumCost),
    target.nativeSymbol
  );

  if (balance < estimatedMaximumCost) {
    throw new Error("Insufficient native balance for the buffered deployment estimate.");
  }

  console.log("Funding preflight: PASS");
  console.log("Broadcast: NO — this command never sends a transaction.");
  console.log("A separate owner-reviewed wallet deployment and signature are still required.");
}

main().catch((error) => {
  console.error("BALMZ deployment preflight failed:", error.message || error);
  process.exitCode = 1;
});
