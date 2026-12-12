const { expect } = require("chai");
const { ethers, network } = require("hardhat");

const ETHER = 10n ** 18n;
const BILLION = 1_000_000_000n * ETHER;
const RESERVE_RECIPIENT = "0xbbdb482ae0895e496676ec84501d2945a404ff2c";

describe("BALMZ EVM fixed-supply deployment", function () {
  it("mints the correct chain-specific supply and reserve state", async function () {
    const chainId = Number((await ethers.provider.getNetwork()).chainId);
    const [defaultSigner] = await ethers.getSigners();
    let deployer = defaultSigner;

    if (chainId === 1 || chainId === 56) {
      await network.provider.send("hardhat_setBalance", [
        RESERVE_RECIPIENT,
        "0x56BC75E2D63100000",
      ]);
      await network.provider.send("hardhat_impersonateAccount", [RESERVE_RECIPIENT]);
      deployer = await ethers.getSigner(RESERVE_RECIPIENT);
    }

    const Token = await ethers.getContractFactory("BalmzToken", deployer);

    if (chainId === 999) {
      await expect(Token.deploy()).to.be.revertedWith("Unsupported BALMZ deployment chain");
      return;
    }

    const token = await Token.deploy();
    await token.waitForDeployment();

    expect(await token.name()).to.equal("BALMZ Token");
    expect(await token.symbol()).to.equal("BALMZ");
    expect(await token.decimals()).to.equal(18n);

    if (chainId === 31337 || chainId === 1) {
      expect(await token.totalSupply()).to.equal(11n * BILLION);
      expect(await token.INITIAL_SUPPLY()).to.equal(11n * BILLION);
      expect(await token.balanceOf(deployer.address)).to.equal(10n * BILLION);
      expect(await token.RESERVE_MINTED_SUPPLY()).to.equal(BILLION);

      const vestingAddress = await token.RESERVE_VESTING_WALLET();
      expect(vestingAddress).not.to.equal(ethers.ZeroAddress);
      const vesting = await ethers.getContractAt("BalmzReserveVesting", vestingAddress);
      expect(await vesting.token()).to.equal(await token.getAddress());
      expect((await vesting.beneficiary()).toLowerCase()).to.equal(RESERVE_RECIPIENT);
      expect(await vesting.totalAllocation()).to.equal(BILLION);
      expect(await vesting.released()).to.equal(0n);
      expect(await token.balanceOf(vestingAddress)).to.equal(BILLION);
      expect(await vesting.cliffTimestamp() - await vesting.startTimestamp()).to.equal(365n * 24n * 60n * 60n);
      expect(await vesting.vestingEndTimestamp() - await vesting.cliffTimestamp()).to.equal(1095n * 24n * 60n * 60n);
    } else if (chainId === 56) {
      expect(await token.totalSupply()).to.equal(10n * BILLION);
      expect(await token.INITIAL_SUPPLY()).to.equal(10n * BILLION);
      expect(await token.balanceOf(deployer.address)).to.equal(10n * BILLION);
      expect(await token.RESERVE_MINTED_SUPPLY()).to.equal(0n);
      expect(await token.RESERVE_VESTING_WALLET()).to.equal(ethers.ZeroAddress);
    } else if (chainId === 11155111) {
      expect(await token.totalSupply()).to.equal(BILLION);
      expect(await token.INITIAL_SUPPLY()).to.equal(BILLION);
      expect(await token.balanceOf(deployer.address)).to.equal(BILLION);
      expect(await token.RESERVE_MINTED_SUPPLY()).to.equal(0n);
      expect(await token.RESERVE_VESTING_WALLET()).to.equal(ethers.ZeroAddress);
    } else {
      throw new Error(`Unexpected test chain ID: ${chainId}`);
    }

    if (chainId === 1 || chainId === 56) {
      await network.provider.send("hardhat_stopImpersonatingAccount", [RESERVE_RECIPIENT]);
    }
  });;
});
