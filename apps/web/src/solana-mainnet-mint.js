import {
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

export const SOLANA_MAINNET_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
export const SOLANA_CLASSIC_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const SOLANA_ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const BALMZ_SOLANA_DECIMALS = 9;
export const BALMZ_SOLANA_MAINNET_SUPPLY = 10_000_000_000n;
export const BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS = BALMZ_SOLANA_MAINNET_SUPPLY * (10n ** BigInt(BALMZ_SOLANA_DECIMALS));
const MINT_ACCOUNT_SIZE = 82;
export const SOLANA_TOKEN_METADATA_PROGRAM_ID = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
export const BALMZ_SOLANA_METADATA_URI = "https://raw.githubusercontent.com/PWFB/world-wallet-ai/73f2bd8bd63542cb3de0fae4f0ab5a7746729a4d/assets/balmz/solana-token-metadata.json";

function encodeBorshString(value) {
  const bytes = new TextEncoder().encode(value);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, bytes.length, true);
  return [length, bytes];
}

export function deriveBalmzSolanaMetadataAddress(mintAddress) {
  const metadataProgram = new PublicKey(SOLANA_TOKEN_METADATA_PROGRAM_ID);
  const mint = new PublicKey(mintAddress);
  const [metadata] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("metadata"), metadataProgram.toBytes(), mint.toBytes()],
    metadataProgram,
  );
  return metadata.toBase58();
}

function createMetadataAccountV3Instruction({ mint, authority, payer, metadataProgram }) {
  const [metadata] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("metadata"), metadataProgram.toBytes(), mint.toBytes()],
    metadataProgram,
  );
  const fields = [
    ...encodeBorshString("BALMZ"),
    ...encodeBorshString("BALMZ"),
    ...encodeBorshString(BALMZ_SOLANA_METADATA_URI),
  ];
  const data = new Uint8Array([
    33, // CreateMetadataAccountV3
    ...fields.flatMap(part => Array.from(part)),
    0, 0, // seller fee basis points
    0, // creators: None
    0, // collection: None
    0, // uses: None
    1, // isMutable
    0, // collection details: None
  ]);
  return new TransactionInstruction({
    programId: metadataProgram,
    keys: [
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

const U64_MAX = (1n << 64n) - 1n;

function canonicalPublicKey(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required.`);
  let key;
  try { key = new PublicKey(value); } catch { throw new Error(`${field} is not a valid Solana public key.`); }
  if (key.toBase58() !== value) throw new Error(`${field} must use canonical base58 encoding.`);
  return key;
}

function encodeU64LE(value) {
  const amount = BigInt(value);
  if (amount < 0n || amount > U64_MAX) throw new Error("The BALMZ supply does not fit the SPL Token u64 amount field.");
  const data = new Uint8Array(8);
  new DataView(data.buffer).setBigUint64(0, amount, true);
  return data;
}

function deriveAssociatedTokenAddress(owner, mint, tokenProgram, associatedProgram) {
  const [address] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    associatedProgram,
  );
  return address;
}

function initializeMintInstruction(mint, authority, tokenProgram) {
  const data = new Uint8Array(67);
  data[0] = 0; // InitializeMint
  data[1] = BALMZ_SOLANA_DECIMALS;
  data.set(authority.toBytes(), 2);
  data[34] = 1; // Freeze authority is retained only until post-mint independent verification.
  data.set(authority.toBytes(), 35);
  return new TransactionInstruction({
    programId: tokenProgram,
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: data,
  });
}

function createAssociatedTokenAccountInstruction(payer, ata, owner, mint, tokenProgram, associatedProgram) {
  return new TransactionInstruction({
    programId: associatedProgram,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array(),
  });
}


function mintToCheckedInstruction(mint, destination, authority, tokenProgram) {
  const amount = encodeU64LE(BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS);
  const data = new Uint8Array(10);
  data[0] = 0x0d; // MintToChecked
  data.set(amount, 1);
  data[9] = BALMZ_SOLANA_DECIMALS;
  return new TransactionInstruction({
    programId: tokenProgram,
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
    ],
    data: data,
  });
}

/**
 * Builds and wallet-signs (but never broadcasts) the initial BALMZ-SOL mint transaction.
 * The ephemeral mint keypair is generated in memory and signs only the mint-account creation.
 * The connected wallet signs as fee payer and mint/freeze authority. No key material is returned.
 */
export async function prepareSolanaMainnetBalmzMint({
  clusterGenesisHash,
  authorityAddress,
  distributionOwnerAddress,
  rentExemptLamports,
  recentBlockhash,
  provider,
}) {
  if (clusterGenesisHash !== SOLANA_MAINNET_GENESIS_HASH) {
    throw new Error("Refusing to prepare BALMZ mint transaction outside Solana Mainnet-beta.");
  }
  const authority = canonicalPublicKey(authorityAddress, "Mint authority");
  const distributionOwner = canonicalPublicKey(distributionOwnerAddress, "Distribution owner");
  if (!Number.isSafeInteger(rentExemptLamports) || rentExemptLamports <= 0) {
    throw new Error("A positive, RPC-quoted mint-account rent exemption is required.");
  }
  const blockhash = canonicalPublicKey(recentBlockhash, "Recent blockhash").toBase58();
  if (!provider || typeof provider.signTransaction !== "function") {
    throw new Error("A connected Solana wallet with signTransaction is required.");
  }
  const connected = provider.publicKey?.toBase58?.() || String(provider.publicKey || "");
  if (connected !== authority.toBase58()) {
    throw new Error("Connect the wallet designated as the BALMZ mint authority.");
  }

  const tokenProgram = new PublicKey(SOLANA_CLASSIC_TOKEN_PROGRAM_ID);
  const associatedProgram = new PublicKey(SOLANA_ASSOCIATED_TOKEN_PROGRAM_ID);
  const metadataProgram = new PublicKey(SOLANA_TOKEN_METADATA_PROGRAM_ID);
  const mintKeypair = Keypair.generate();
  const mint = mintKeypair.publicKey;
  const distributionAta = deriveAssociatedTokenAddress(distributionOwner, mint, tokenProgram, associatedProgram);
  const transaction = new Transaction({
    feePayer: authority,
    recentBlockhash: blockhash,
  }).add(
    SystemProgram.createAccount({
      fromPubkey: authority,
      newAccountPubkey: mint,
      lamports: rentExemptLamports,
      space: MINT_ACCOUNT_SIZE,
      programId: tokenProgram,
    }),
    initializeMintInstruction(mint, authority, tokenProgram),
    createMetadataAccountV3Instruction({ mint, authority, payer: authority, metadataProgram }),
    createAssociatedTokenAccountInstruction(authority, distributionAta, distributionOwner, mint, tokenProgram, associatedProgram),
    mintToCheckedInstruction(mint, distributionAta, authority, tokenProgram),
  );

  transaction.partialSign(mintKeypair);
  const expectedMessage = transaction.serializeMessage();
  const signed = await provider.signTransaction(transaction);
  if (!(signed instanceof Transaction)) throw new Error("The wallet did not return a legacy Solana transaction.");
  const actualMessage = signed.serializeMessage();
  if (actualMessage.length !== expectedMessage.length || actualMessage.some((byte, index) => byte !== expectedMessage[index])) {
    throw new Error("The wallet changed the BALMZ mint transaction after review.");
  }
  if (!signed.verifySignatures()) throw new Error("The BALMZ mint transaction is missing a valid required signature.");

  const signedBytes = signed.serialize({ requireAllSignatures: true, verifySignatures: true });
  let binary = "";
  for (const byte of signedBytes) binary += String.fromCharCode(byte);
  const signedTransactionBase64 = btoa(binary);
  return Object.freeze({
    mintAddress: mint.toBase58(),
    distributionOwnerAddress: distributionOwner.toBase58(),
    distributionTokenAccount: distributionAta.toBase58(),
    authorityAddress: authority.toBase58(),
    decimals: BALMZ_SOLANA_DECIMALS,
    supplyBaseUnits: BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS.toString(),
    signedTransactionBase64,
    broadcasted: false,
  });
}
