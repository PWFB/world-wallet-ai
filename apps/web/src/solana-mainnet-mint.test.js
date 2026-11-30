import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS,
  SOLANA_MAINNET_GENESIS_HASH,
  SOLANA_CLASSIC_TOKEN_PROGRAM_ID,
  SOLANA_ASSOCIATED_TOKEN_PROGRAM_ID,
  prepareSolanaMainnetBalmzMint,
} from "./solana-mainnet-mint.js";

const blockhash = Keypair.generate().publicKey.toBase58();
const rentExemptLamports = 1_461_600;

function wallet(authority, mutate) {
  return {
    publicKey: authority.publicKey,
    async signTransaction(transaction) {
      if (mutate) mutate(transaction);
      transaction.partialSign(authority);
      return transaction;
    },
  };
}

async function prepare(overrides = {}) {
  const authority = Keypair.generate();
  const distributionOwner = Keypair.generate().publicKey;
  const result = await prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: distributionOwner.toBase58(),
    rentExemptLamports,
    recentBlockhash: blockhash,
    provider: wallet(authority),
    ...overrides,
  });
  return { authority, distributionOwner, result };
}

test("prepares a signed Mainnet-only 10B BALMZ mint without broadcasting", async () => {
  const { authority, distributionOwner, result } = await prepare();
  assert.equal(result.decimals, 9);
  assert.equal(result.supplyBaseUnits, BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS.toString());
  assert.equal(result.authorityAddress, authority.publicKey.toBase58());
  assert.equal(result.distributionOwnerAddress, distributionOwner.toBase58());
  assert.equal(result.broadcasted, false);
  const transaction = Transaction.from(Buffer.from(result.signedTransactionBase64, "base64"));
  assert.equal(transaction.feePayer.toBase58(), authority.publicKey.toBase58());
  assert.equal(transaction.instructions.length, 6);
  assert.equal(transaction.instructions[0].programId.toBase58(), "11111111111111111111111111111111");
  assert.equal(transaction.instructions[1].programId.toBase58(), SOLANA_CLASSIC_TOKEN_PROGRAM_ID);
  assert.equal(transaction.instructions[2].programId.toBase58(), SOLANA_ASSOCIATED_TOKEN_PROGRAM_ID);
  assert.equal(transaction.instructions[3].programId.toBase58(), SOLANA_CLASSIC_TOKEN_PROGRAM_ID);
  assert.equal(transaction.instructions[4].programId.toBase58(), SOLANA_CLASSIC_TOKEN_PROGRAM_ID);
  assert.equal(transaction.instructions[5].programId.toBase58(), SOLANA_CLASSIC_TOKEN_PROGRAM_ID);
  assert.equal(transaction.instructions[1].data[0], 0); // InitializeMint
  assert.equal(transaction.instructions[1].data[1], 9);
  assert.equal(transaction.instructions[1].data[34], 1); // Retained freeze authority pending independent verification
  assert.equal(transaction.instructions[3].data[0], 0x0d); // MintToChecked
  assert.equal(new DataView(transaction.instructions[3].data.buffer, transaction.instructions[3].data.byteOffset).getBigUint64(1, true), BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS);
  assert.equal(transaction.instructions[3].data[9], 9);
  assert.deepEqual(Array.from(transaction.instructions[4].data), [6, 0, 0, 0, 0, 0]); // SetAuthority(MintTokens, None)
  assert.deepEqual(Array.from(transaction.instructions[5].data), [6, 1, 0, 0, 0, 0]); // SetAuthority(FreezeAccount, None)
  assert.equal(transaction.instructions[4].data.length, 6);
  assert.equal(transaction.instructions[5].data.length, 6);
  assert.equal(transaction.verifySignatures(), true);
});

test("refuses non-Mainnet genesis before requesting a wallet signature", async () => {
  const authority = Keypair.generate();
  let called = false;
  await assert.rejects(prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: "Devnet",
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: Keypair.generate().publicKey.toBase58(),
    rentExemptLamports,
    recentBlockhash: blockhash,
    provider: { publicKey: authority.publicKey, async signTransaction() { called = true; } },
  }), /outside Solana Mainnet-beta/);
  assert.equal(called, false);
});

test("rejects a wrong connected authority before asking for a signature", async () => {
  const authority = Keypair.generate();
  const wrong = Keypair.generate();
  await assert.rejects(prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: Keypair.generate().publicKey.toBase58(),
    rentExemptLamports,
    recentBlockhash: blockhash,
    provider: wallet(wrong),
  }), /designated as the BALMZ mint authority/);
});

test("rejects invalid rent and blockhash inputs", async () => {
  const { authority, distributionOwner } = await prepare();
  await assert.rejects(prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: distributionOwner.toBase58(),
    rentExemptLamports: 0,
    recentBlockhash: blockhash,
    provider: wallet(authority),
  }), /rent exemption/);
  await assert.rejects(prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: distributionOwner.toBase58(),
    rentExemptLamports,
    recentBlockhash: "not-a-blockhash",
    provider: wallet(authority),
  }), /Recent blockhash/);
});

test("rejects a wallet that mutates the reviewed mint transaction", async () => {
  const authority = Keypair.generate();
  const provider = wallet(authority, transaction => {
    transaction.instructions[3].data[1] ^= 1;
  });
  await assert.rejects(prepareSolanaMainnetBalmzMint({
    clusterGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
    authorityAddress: authority.publicKey.toBase58(),
    distributionOwnerAddress: Keypair.generate().publicKey.toBase58(),
    rentExemptLamports,
    recentBlockhash: blockhash,
    provider,
  }), /changed the BALMZ mint transaction/);
});
