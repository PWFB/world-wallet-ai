require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
require("dotenv").config();

const PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY || "";
const ETH_RPC_URL = process.env.ETH_RPC_URL || "";
const BNB_RPC_URL = process.env.BSC_RPC_URL || process.env.WORLD_WALLET_BSC_RPC_URL || "";
// Public fallback is for testnet development only; prefer a dedicated RPC provider for deployment.
const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL || process.env.WORLD_WALLET_SEPOLIA_RPC_URL || "https://rpc.sepolia.dev";
const accounts = PRIVATE_KEY ? [PRIVATE_KEY] : [];

// Keep release bytecode reproducible: compiler, EVM target, optimizer and metadata
// settings are explicit rather than inherited from changing compiler defaults.
const RELEASE_SOLC_VERSION = "0.8.24";

module.exports = {
  solidity: {
    version: RELEASE_SOLC_VERSION,
    settings: {
      optimizer: { enabled: false, runs: 200 },
      evmVersion: "shanghai",
      metadata: { bytecodeHash: "ipfs", appendCBOR: true },
    },
  },
  networks: {
    hardhat: {
      chainId: Number(process.env.HARDHAT_CHAIN_ID || 31337),
    },
    ethereum: {
      url: ETH_RPC_URL,
      chainId: 1,
      accounts,
    },
    bnb: {
      url: BNB_RPC_URL,
      chainId: 56,
      accounts,
    },
    sepolia: {
      url: SEPOLIA_RPC_URL,
      chainId: 11155111,
      accounts,
    },
  },
};
