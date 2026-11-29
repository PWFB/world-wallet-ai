import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  decodePreparedSolanaDelivery,
  discoverSolanaSigningProvider,
  signPreparedSolanaDelivery,
} from "./solana-delivery-wallet.js";

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

function prepared(authority, recipient) {
  const mint = Keypair.generate();
  const source = Keypair.generate();
  const data = Buffer.alloc(10);
  data[0] = 12; // SPL Token TransferChecked
  data.writeBigUInt64LE(1n, 1);
  data[9] = 9;
  const instruction = new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: source.publicKey, isSigner: false, isWritable: true },
      { pubkey: mint.publicKey, isSigner: false, isWritable: false },
      { pubkey: recipient.publicKey, isSigner: false, isWritable: true },
      { pubkey: authority.publicKey, isSigner: true, isWritable: false },
    ],
    data,
  });
  const transaction = new Transaction({
    feePayer: authority.publicKey,
    recentBlockhash: "11111111111111111111111111111111",
  }).add(instruction);
  return {
    encoded: Buffer.from(transaction.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64"),
    expectedTransfer: {
      sourceTokenAccount: source.publicKey.toBase58(),
      mintAddress: mint.publicKey.toBase58(),
      destinationTokenAccount: recipient.publicKey.toBase58(),
      amountBaseUnits: "1",
      decimals: 9,
    },
  };
}

test("prepared delivery decoding requires the expected authority as fee payer and signer", () => {
  const authority = Keypair.generate();
  const recipient = Keypair.generate();
  const { encoded, expectedTransfer } = prepared(authority, recipient);
  const decoded = decodePreparedSolanaDelivery(encoded, authority.publicKey.toBase58(), expectedTransfer);
  assert.equal(decoded.feePayer.toBase58(), authority.publicKey.toBase58());
  assert.throws(() => decodePreparedSolanaDelivery(encoded, recipient.publicKey.toBase58(), expectedTransfer), /configured delivery authority/);
});

test("wallet helper signs only the exact prepared message", async () => {
  const authority = Keypair.generate();
  const recipient = Keypair.generate();
  const { encoded, expectedTransfer } = prepared(authority, recipient);
  const provider = {
    publicKey: authority.publicKey,
    async signTransaction(transaction) {
      transaction.partialSign(authority);
      return transaction;
    },
  };
  const result = await signPreparedSolanaDelivery({
    unsignedTransactionBase64: encoded,
    expectedAuthority: authority.publicKey.toBase58(),
    expectedTransfer,
    provider,
  });
  assert.equal(result.signerAddress, authority.publicKey.toBase58());
  assert.equal(result.messageUnchanged, true);
  const signedBytes = Buffer.from(result.signedTransactionBase64, "base64");
  const signedTransaction = Transaction.from(signedBytes);
  const originalTransaction = Transaction.from(Buffer.from(encoded, "base64"));
  assert.equal(
    signedTransaction.serializeMessage().toString("hex"),
    originalTransaction.serializeMessage().toString("hex")
  );
  assert.equal(signedTransaction.verifySignatures(), true);
  assert.notEqual(signedTransaction.signatures[0].signature, null);
});

test("wallet helper rejects the wrong connected signer before asking for a signature", async () => {
  const authority = Keypair.generate();
  const other = Keypair.generate();
  const recipient = Keypair.generate();
  const { encoded, expectedTransfer } = prepared(authority, recipient);
  const provider = {
    publicKey: other.publicKey,
    async signTransaction() {
      assert.fail("wallet should not be asked to sign");
    },
  };
  await assert.rejects(
    signPreparedSolanaDelivery({
      unsignedTransactionBase64: encoded,
      expectedAuthority: authority.publicKey.toBase58(),
      expectedTransfer,
      provider,
    }),
    /controls the configured BALMZ distribution account/,
  );
});

test("prepared transaction rejects a non-token instruction even when it has one instruction", () => {
  const authority = Keypair.generate();
  const recipient = Keypair.generate();
  const transaction = new Transaction({
    feePayer: authority.publicKey,
    recentBlockhash: "11111111111111111111111111111111",
  }).add(SystemProgram.transfer({
    fromPubkey: authority.publicKey,
    toPubkey: recipient.publicKey,
    lamports: 1,
  }));
  const encoded = Buffer.from(transaction.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64");
  assert.throws(() => decodePreparedSolanaDelivery(encoded, authority.publicKey.toBase58(), { sourceTokenAccount: "", mintAddress: "", destinationTokenAccount: "", amountBaseUnits: "1", decimals: 9 }), /classic SPL Token instruction/);
});

test("provider discovery accepts supported injected Solana wallets only", () => {
  const provider = { signTransaction() {} };
  assert.equal(discoverSolanaSigningProvider({ phantom: { solana: provider } }), provider);
  assert.equal(discoverSolanaSigningProvider({ solflare: { connect() {} } }), null);
});


test("prepared delivery rejects a mismatched source, mint, destination, amount, or decimals", () => {
  const authority = Keypair.generate();
  const recipient = Keypair.generate();
  const { encoded, expectedTransfer } = prepared(authority, recipient);
  for (const [field, value] of [
    ["sourceTokenAccount", Keypair.generate().publicKey.toBase58()],
    ["mintAddress", Keypair.generate().publicKey.toBase58()],
    ["destinationTokenAccount", Keypair.generate().publicKey.toBase58()],
    ["amountBaseUnits", "2"],
    ["decimals", 8],
  ]) {
    assert.throws(
      () => decodePreparedSolanaDelivery(encoded, authority.publicKey.toBase58(), { ...expectedTransfer, [field]: value }),
      /does not match|amount or decimals/,
      field,
    );
  }
});

test("wallet helper rejects a wallet that changes the approved transaction message", async () => {
  const authority = Keypair.generate();
  const recipient = Keypair.generate();
  const otherRecipient = Keypair.generate();
  const { encoded, expectedTransfer } = prepared(authority, recipient);
  const provider = {
    publicKey: authority.publicKey,
    async signTransaction(transaction) {
      const changed = Transaction.from(transaction.serialize({ requireAllSignatures: false, verifySignatures: false }));
      changed.instructions[0].keys[2] = {
        ...changed.instructions[0].keys[2],
        pubkey: otherRecipient.publicKey,
      };
      changed.partialSign(authority);
      return changed;
    },
  };
  await assert.rejects(
    signPreparedSolanaDelivery({
      unsignedTransactionBase64: encoded,
      expectedAuthority: authority.publicKey.toBase58(),
      expectedTransfer,
      provider,
    }),
    /changed the approved transaction message/,
  );
});
