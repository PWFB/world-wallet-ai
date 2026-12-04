import { useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { getNeonAccessToken } from "./auth-client.js";
import { isUsableNeonAccessToken } from "./neon-token.js";
import {
  BALMZ_SOLANA_MAINNET_SUPPLY,
  BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS,
  SOLANA_CLASSIC_TOKEN_PROGRAM_ID,
  SOLANA_MAINNET_GENESIS_HASH,
  SOLANA_TOKEN_METADATA_PROGRAM_ID,
  BALMZ_SOLANA_METADATA_URI,
  deriveBalmzSolanaMetadataAddress,
  prepareSolanaMainnetBalmzMint,
} from "./solana-mainnet-mint.js";

const EXPECTED_AUTHORITY = "7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN";
const MAINNET_RPC = "https://api.mainnet-beta.solana.com";
const SECONDARY_MAINNET_RPC = "https://solana-rpc.publicnode.com";

async function adminAuthHeaders(accessToken) {
  if (String(accessToken || "").startsWith("wwpin_")) return { Authorization: "Bearer " + accessToken };
  const freshToken = await getNeonAccessToken({ forceRefresh: true });
  const token = freshToken || (isUsableNeonAccessToken(accessToken) ? accessToken : "");
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  return { Authorization: "Bearer " + token };
}

function phantomProvider() {
  return window.phantom?.solana?.isPhantom ? window.phantom.solana
    : window.solana?.isPhantom ? window.solana : null;
}

function decodeSignedTransaction(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error("The signed transaction payload is unavailable or invalid.");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function verifyMintAtRpc(connection, { signature, mintAddress, tokenAccountAddress }) {
  const genesisHash = await connection.getGenesisHash();
  if (genesisHash !== SOLANA_MAINNET_GENESIS_HASH) throw new Error("An RPC source is not Solana Mainnet-beta.");
  const mintKey = new PublicKey(mintAddress);
  const tokenAccountKey = new PublicKey(tokenAccountAddress);
  const metadataKey = new PublicKey(deriveBalmzSolanaMetadataAddress(mintAddress));
  const [mintResponse, tokenResponse, metadataResponse, statusResponse] = await Promise.all([
    connection.getParsedAccountInfo(mintKey, "finalized"),
    connection.getParsedAccountInfo(tokenAccountKey, "finalized"),
    connection.getAccountInfo(metadataKey, "finalized"),
    connection.getSignatureStatuses([signature], { searchTransactionHistory: true }),
  ]);
  const mintAccount = mintResponse.value;
  const tokenAccount = tokenResponse.value;
  const metadataAccount = metadataResponse;
  const signatureStatus = statusResponse.value?.[0];
  if (!mintAccount || mintAccount.owner.toBase58() !== SOLANA_CLASSIC_TOKEN_PROGRAM_ID) {
    throw new Error("The mint account is missing or is not owned by the classic SPL Token Program.");
  }
  if (!tokenAccount || tokenAccount.owner.toBase58() !== SOLANA_CLASSIC_TOKEN_PROGRAM_ID) {
    throw new Error("The distribution token account is missing or has the wrong owner program.");
  }
  const mintInfo = mintAccount.data?.parsed?.info;
  const tokenInfo = tokenAccount.data?.parsed?.info;
  if (!mintInfo || !tokenInfo) throw new Error("The RPC did not return parsed SPL mint and token-account state.");
  if (!metadataAccount || metadataAccount.owner.toBase58() !== SOLANA_TOKEN_METADATA_PROGRAM_ID) {
    throw new Error("The Metaplex metadata PDA is missing or is not owned by the canonical metadata program.");
  }
  const metadataBytes = metadataAccount.data;
  function readMetadataString(offset) {
    if (offset + 4 > metadataBytes.length) throw new Error("The Metaplex metadata account is truncated.");
    const length = new DataView(metadataBytes.buffer, metadataBytes.byteOffset + offset, 4).getUint32(0, true);
    const start = offset + 4;
    const end = start + length;
    if (end > metadataBytes.length) throw new Error("The Metaplex metadata string exceeds the account data.");
    return { value: new TextDecoder().decode(metadataBytes.slice(start, end)).replace(/\\0+$/g, ""), next: end };
  }
  const metadataName = readMetadataString(65);
  const metadataSymbol = readMetadataString(metadataName.next);
  const metadataUri = readMetadataString(metadataSymbol.next);
  if (metadataName.value !== "BALMZ" || metadataSymbol.value !== "BALMZ" || metadataUri.value !== BALMZ_SOLANA_METADATA_URI) {
    throw new Error("The finalized Metaplex metadata does not match the approved BALMZ name, symbol and canonical URI.");
  }
  if (Number(mintInfo.decimals) !== 9 ||
      String(mintInfo.supply) !== BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS.toString() ||
      mintInfo.isInitialized !== true ||
      mintInfo.mintAuthority !== EXPECTED_AUTHORITY ||
      mintInfo.freezeAuthority !== EXPECTED_AUTHORITY) {
    throw new Error("The finalized mint state does not match the approved BALMZ supply, decimals or authority policy.");
  }
  if (tokenInfo.mint !== mintAddress ||
      tokenInfo.owner !== EXPECTED_AUTHORITY ||
      String(tokenInfo.tokenAmount?.amount) !== BALMZ_SOLANA_MAINNET_SUPPLY_BASE_UNITS.toString() ||
      Number(tokenInfo.tokenAmount?.decimals) !== 9 ||
      tokenInfo.state !== "initialized") {
    throw new Error("The distribution token account does not contain the exact approved BALMZ supply.");
  }
  if (!signatureStatus || signatureStatus.err || signatureStatus.confirmationStatus !== "finalized") {
    throw new Error("This RPC has not independently observed the deployment signature as finalized.");
  }
  return {
    mintAddress,
    tokenAccountAddress,
    supplyBaseUnits: String(mintInfo.supply),
    decimals: Number(mintInfo.decimals),
    mintAuthority: mintInfo.mintAuthority,
    freezeAuthority: mintInfo.freezeAuthority,
    metadataAddress: metadataKey.toBase58(),
    metadataUri: BALMZ_SOLANA_METADATA_URI,
    finalized: true,
  };
}

export default function BalmzMainnetMintAdminPanel({ accessToken, apiBaseUrl }) {
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [broadcastConfirmed, setBroadcastConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signedMint, setSignedMint] = useState(null);

  async function verifyAdmin() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/admin/balmz/presale/deliveries?state=active", {
        cache: "no-store",
        headers: await adminAuthHeaders(accessToken),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Administrator authorization is required.");
      setAdminVerified(true);
      setAdminChecked(true);
      setNotice("Backend administrator authorization verified. Mainnet actions still require separate wallet confirmations.");
    } catch (cause) {
      setAdminVerified(false); setAdminChecked(true);
      setError(cause.message || "Could not verify administrator authorization.");
    } finally { setBusy(false); }
  }

  async function connectPhantom() {
    setError(""); setNotice(""); setSignedMint(null); setBroadcastConfirmed(false);
    try {
      const provider = phantomProvider();
      if (!provider || typeof provider.connect !== "function") throw new Error("Open World Wallet AI inside Phantom's browser or install the Phantom extension.");
      const result = await provider.connect();
      const address = result?.publicKey?.toBase58?.() || provider.publicKey?.toBase58?.() || "";
      if (address !== EXPECTED_AUTHORITY) throw new Error("Connected Phantom address does not match the designated BALMZ authority. No transaction was prepared.");
      setWalletAddress(address);
      setNotice("Designated Phantom authority connected. No transaction has been signed or submitted.");
    } catch (cause) { setWalletAddress(""); setError(cause.message || "Phantom connection failed."); }
  }

  async function prepareAndSign() {
    setBusy(true); setError(""); setNotice(""); setSignedMint(null); setBroadcastConfirmed(false);
    try {
      if (!adminVerified) throw new Error("Verify backend administrator access first.");
      if (!confirmed) throw new Error("Review and confirm the transaction scope before requesting a wallet signature.");
      const provider = phantomProvider();
      if (!provider || !provider.publicKey) throw new Error("Connect the designated Phantom wallet first.");
      const address = provider.publicKey.toBase58?.() || String(provider.publicKey);
      if (address !== EXPECTED_AUTHORITY || address !== walletAddress) throw new Error("The connected Phantom wallet changed. Reconnect and verify the designated authority.");
      const connection = new Connection(MAINNET_RPC, { commitment: "finalized", confirmTransactionInitialTimeout: 30000 });
      const [genesisHash, rentExemptLamports, latestBlockhash] = await Promise.all([
        connection.getGenesisHash(),
        connection.getMinimumBalanceForRentExemption(82, "finalized"),
        connection.getLatestBlockhash("finalized"),
      ]);
      if (genesisHash !== SOLANA_MAINNET_GENESIS_HASH) throw new Error("Primary RPC genesis hash does not match Solana Mainnet-beta.");
      const result = await prepareSolanaMainnetBalmzMint({
        clusterGenesisHash: genesisHash,
        authorityAddress: EXPECTED_AUTHORITY,
        distributionOwnerAddress: EXPECTED_AUTHORITY,
        rentExemptLamports,
        recentBlockhash: latestBlockhash.blockhash,
        provider,
      });
      setSignedMint({
        mintAddress: result.mintAddress,
        distributionTokenAccount: result.distributionTokenAccount,
        signedTransactionBase64: result.signedTransactionBase64,
        rentExemptLamports,
        recentBlockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
        broadcasted: false,
        broadcastAttempted: false,
        signature: "",
        verifiedOnTwoRpcs: false,
        verificationError: "",
      });
      setNotice("Phantom signature captured locally. The mint does not exist on Mainnet until you separately authorize broadcast.");
    } catch (cause) {
      setError(cause.message || "Mint transaction preparation or wallet signing failed.");
    } finally { setBusy(false); }
  }

  async function broadcastAndVerify() {
    setBusy(true); setError(""); setNotice("");
    let signature = "";
    try {
      if (!signedMint || signedMint.broadcasted) throw new Error("A fresh signed transaction is required. Do not submit a transaction twice.");
      if (!broadcastConfirmed) throw new Error("A separate broadcast authorization is required.");
      const provider = phantomProvider();
      const connectedAddress = provider?.publicKey?.toBase58?.() || String(provider?.publicKey || "");
      if (connectedAddress !== EXPECTED_AUTHORITY || connectedAddress !== walletAddress) {
        throw new Error("The designated Phantom wallet is no longer connected. Reconnect before submitting.");
      }
      const primary = new Connection(MAINNET_RPC, { commitment: "confirmed", confirmTransactionInitialTimeout: 60000 });
      const secondary = new Connection(SECONDARY_MAINNET_RPC, { commitment: "finalized", confirmTransactionInitialTimeout: 60000 });
      const [primaryGenesis, secondaryGenesis, blockHeight] = await Promise.all([
        primary.getGenesisHash(),
        secondary.getGenesisHash(),
        primary.getBlockHeight("confirmed"),
      ]);
      if (primaryGenesis !== SOLANA_MAINNET_GENESIS_HASH || secondaryGenesis !== SOLANA_MAINNET_GENESIS_HASH) {
        throw new Error("Both verification RPCs must identify the canonical Solana Mainnet-beta cluster.");
      }
      if (blockHeight > signedMint.lastValidBlockHeight) {
        throw new Error("The signed transaction blockhash has expired. It was not submitted; prepare and sign a fresh transaction.");
      }
      const rawTransaction = decodeSignedTransaction(signedMint.signedTransactionBase64);
      // Mark the submission attempt before calling the RPC. A network timeout can
      // occur after a node accepted the bytes; never re-enable the same signed
      // transaction for a second broadcast when the RPC response is ambiguous.
      setSignedMint(current => current ? { ...current, broadcastAttempted: true } : current);
      signature = await primary.sendRawTransaction(rawTransaction, {
        skipPreflight: false,
        preflightCommitment: "confirmed",
        maxRetries: 3,
      });
      setSignedMint(current => current ? { ...current, broadcasted: true, signature } : current);
      setNotice("Transaction submitted. Waiting for finalized state and independent RPC checks; do not retry this transaction.");
      const confirmation = await primary.confirmTransaction({
        signature,
        blockhash: signedMint.recentBlockhash,
        lastValidBlockHeight: signedMint.lastValidBlockHeight,
      }, "finalized");
      if (confirmation.value.err) throw new Error("Solana finalized the transaction with an on-chain error. Inspect the signature; do not retry automatically.");
      const checks = await Promise.all([
        verifyMintAtRpc(primary, {
          signature,
          mintAddress: signedMint.mintAddress,
          tokenAccountAddress: signedMint.distributionTokenAccount,
        }),
        verifyMintAtRpc(secondary, {
          signature,
          mintAddress: signedMint.mintAddress,
          tokenAccountAddress: signedMint.distributionTokenAccount,
        }),
      ]);
      if (JSON.stringify(checks[0]) !== JSON.stringify(checks[1])) {
        throw new Error("The two RPC providers returned different finalized mint state. Keep release controls closed and investigate.");
      }
      setSignedMint(current => current ? { ...current, broadcasted: true, signature, verifiedOnTwoRpcs: true, verificationError: "" } : current);
      setNotice("Solana Mainnet mint finalized. Both RPC sources independently match the exact 10B supply, 9 decimals, distribution balance and retained authorities.");
    } catch (cause) {
      if (signature) {
        setSignedMint(current => current ? { ...current, broadcasted: true, broadcastAttempted: true, signature, verificationError: cause.message || "Independent verification is pending." } : current);
        setError("A transaction signature was returned: " + signature + ". It may already be on-chain. Do not retry or create another mint. Verify this signature before taking further action. " + (cause.message || ""));
      } else if (signedMint && !signedMint.broadcastAttempted) {
        setSignedMint(current => current ? { ...current, broadcastAttempted: true, verificationError: "Broadcast request outcome is unknown. Inspect Phantom and the Mainnet explorer before any new attempt." } : current);
        setError("The RPC request may have reached the network even though no signature response was received. This signed transaction is now locked against retry. Check the wallet activity and Mainnet explorer before creating anything else. " + (cause.message || ""));
      } else {
        setError(cause.message || "Solana Mainnet submission did not complete.");
      }
    } finally { setBusy(false); }
  }

  if (!adminVerified) return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head"><div><h2>BALMZ-SOL Mainnet mint deployment</h2><span>Admin-only · Phantom wallet signature · separate broadcast confirmation.</span></div>
      <button type="button" className="secondary" disabled={busy} onClick={verifyAdmin}>{busy ? "Verifying…" : "Verify admin access"}</button>
    </div>
    {adminChecked && !adminVerified && <p className="feature-error" role="alert">Administrator authorization was not confirmed. Mint controls remain hidden.</p>}
    {error && <div className="feature-error" role="alert">{error}</div>}
    <p className="security-note">The backend must authorize the administrator before mint controls are shown. No private key or seed phrase is requested.</p>
  </article>;

  return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head"><div><h2>BALMZ-SOL Mainnet mint deployment</h2><span>Administrator verified · Phantom signs locally · broadcast requires a second confirmation.</span></div>
      <button type="button" className="secondary" disabled={busy || Boolean(signedMint?.broadcasted)} onClick={connectPhantom}>Connect designated Phantom</button>
    </div>
    {error && <div className="feature-error" role="alert">{error}</div>}
    {notice && <div className="security-note" role="status">{notice}</div>}
    <div className="tool-row"><div><b>Cluster</b><small>Solana Mainnet-beta · canonical genesis hash checked before signing and broadcast</small></div><strong>Mainnet only</strong></div>
    <div className="tool-row"><div><b>Mint authority / distribution owner</b><small>{EXPECTED_AUTHORITY}</small><small>Connected wallet: {walletAddress || "Not connected or not verified"}</small></div></div>
    <div className="tool-row"><div><b>Fixed supply</b><small>9 decimals · the 1B initial presale tranche remains inside this allocation</small></div><strong>{BALMZ_SOLANA_MAINNET_SUPPLY.toLocaleString("en-US")} BALMZ-SOL</strong></div>
    {signedMint && <div className="tool-list">
      <div className="tool-row"><div><b>Mint address</b><small>{signedMint.mintAddress}</small><a href={"https://explorer.solana.com/address/" + signedMint.mintAddress} target="_blank" rel="noopener noreferrer">Open Mainnet explorer ↗</a></div><strong>{signedMint.broadcasted ? "Submitted" : "Prepared"}</strong></div>
      <div className="tool-row"><div><b>Metaplex token metadata</b><small>{BALMZ_SOLANA_METADATA_URI}</small><a href={"https://explorer.solana.com/address/" + signedMint.mintAddress} target="_blank" rel="noopener noreferrer">Open mint metadata on Mainnet explorer ↗</a></div></div>
      <div className="tool-row"><div><b>Distribution token account</b><small>{signedMint.distributionTokenAccount}</small><a href={"https://explorer.solana.com/address/" + signedMint.distributionTokenAccount} target="_blank" rel="noopener noreferrer">Open Mainnet explorer ↗</a></div></div>
      <div className="tool-row"><div><b>Mint-account rent quote</b><small>{signedMint.rentExemptLamports.toLocaleString("en-US")} lamports</small></div></div>
      <div className="tool-row"><div><b>Transaction status</b><small>{signedMint.verifiedOnTwoRpcs ? "Finalized · two RPC sources agree" : signedMint.broadcasted ? "Submitted · final verification pending" : "Signed locally · not broadcast"}</small></div><strong>{signedMint.verifiedOnTwoRpcs ? "Verified" : signedMint.broadcasted ? "Pending" : "Awaiting authorization"}</strong></div>
      {signedMint.signature && <div className="tool-row"><div><b>Finalized transaction signature</b><small>{signedMint.signature}</small><a href={"https://explorer.solana.com/tx/" + signedMint.signature} target="_blank" rel="noopener noreferrer">Open transaction ↗</a></div></div>}
      {signedMint.verificationError && <div className="feature-error" role="alert">{signedMint.verificationError}</div>}
      {!signedMint.broadcasted && !signedMint.broadcastAttempted && <>
        <label className="security-note" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <input type="checkbox" checked={broadcastConfirmed} onChange={event => setBroadcastConfirmed(event.target.checked)} />
          I separately authorize broadcasting this exact signed Solana Mainnet transaction. It creates the displayed mint, initializes 9 decimals, creates the displayed distribution token account and mints exactly 10,000,000,000 BALMZ-SOL. I understand the rent and network fee are spent and the transaction is irreversible.
        </label>
        <button type="button" className="primary" disabled={busy || !broadcastConfirmed} onClick={broadcastAndVerify}>{busy ? "Submitting and verifying…" : "Authorize broadcast and verify 10B mint"}</button>
      </>}
      <p className="security-note">Mint and freeze authority remain with the designated Phantom wallet. Revoking either authority is a separate irreversible action and is not performed here. The signed transaction remains in this page's memory only.</p>
    </div>}
    <label className="security-note" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={Boolean(signedMint)} />
      I reviewed the Mainnet cluster, designated authority, exact 10B supply, distribution account, rent and transaction expiry. I understand Phantom signing is separate from broadcast.
    </label>
    <button type="button" className="primary" disabled={busy || !confirmed || !walletAddress || Boolean(signedMint)} onClick={prepareAndSign}>
      {busy ? "Preparing wallet review…" : "Prepare and request Phantom signature"}
    </button>
    <p className="presale-warning"><b>Presale and delivery stay closed.</b> A successful mint does not authorize payment acceptance, token distribution, liquidity or public launch. Independent deployment evidence and the remaining release gates are still required.</p>
  </article>;
}
