import test from "node:test";
import assert from "node:assert/strict";
import { submitBalmzEvmWalletDeployment } from "./balmz-evm-wallet-deployment.js";

const artifact = { abi: [], bytecode: "0x60006000" };

test("EVM deployment refuses to request a wallet signature without explicit owner confirmation", async () => {
  let walletCalls = 0;
  const provider = { request: async () => { walletCalls += 1; return null; } };
  await assert.rejects(
    submitBalmzEvmWalletDeployment({ provider, artifact, preflight: {}, ownerConfirmed: false }),
    /Explicit owner confirmation is required/,
  );
  assert.equal(walletCalls, 0);
});

test("EVM deployment rejects caller-fabricated preflight objects before wallet interaction", async () => {
  let walletCalls = 0;
  const provider = { request: async () => { walletCalls += 1; return null; } };
  await assert.rejects(
    submitBalmzEvmWalletDeployment({
      provider,
      artifact,
      preflight: {
        chainId: 1,
        signerAddress: "0xbbdb482ae0895e496676ec84501d2945a404ff2c",
        transaction: { to: null, data: artifact.bytecode },
      },
      ownerConfirmed: true,
    }),
    /Preflight is missing, expired, or was modified/,
  );
  assert.equal(walletCalls, 0);
});
