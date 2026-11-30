import { useState } from "react";
import { getNeonAccessToken } from "./auth-client.js";
import { isUsableNeonAccessToken } from "./neon-token.js";
import { Connection } from "@solana/web3.js";
import {
  BALMZ_SOLANA_MAINNET_SUPPLY,
  SOLANA_MAINNET_GENESIS_HASH,
  prepareSolanaMainnetBalmzMint,
} from "./solana-mainnet-mint.js";

const EXPECTED_AUTHORITY = "7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN";
const MAINNET_RPC = "https://api.mainnet-beta.solana.com";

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

export default function BalmzMainnetMintAdminPanel({ accessToken, apiBaseUrl }) {
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");
  const [confirmed, setConfirmed] = useState(false);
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
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Administrator authorization is required.");
      setAdminVerified(true);
      setAdminChecked(true);
      setNotice("Backend administrator authorization verified. This screen never broadcasts transactions.");
    } catch (cause) {
      setAdminVerified(false); setAdminChecked(true);
      setError(cause.message || "Could not verify administrator authorization.");
    } finally { setBusy(false); }
  }

  async function connectPhantom() {
    setError(""); setNotice(""); setSignedMint(null);
    try {
      const provider = phantomProvider();
      if (!provider || typeof provider.connect !== "function") throw new Error("Open World Wallet AI inside Phantom's browser or install the Phantom extension.");
      const result = await provider.connect();
      const address = result?.publicKey?.toBase58?.() || provider.publicKey?.toBase58?.() || "";
      if (address !== EXPECTED_AUTHORITY) throw new Error("Connected Phantom address does not match the designated BALMZ authority. No transaction was prepared.");
      setWalletAddress(address);
      setNotice("Designated Phantom authority connected. No transaction has been signed.");
    } catch (cause) { setWalletAddress(""); setError(cause.message || "Phantom connection failed."); }
  }

  async function prepareAndSign() {
    setBusy(true); setError(""); setNotice(""); setSignedMint(null);
    try {
      if (!adminVerified) throw new Error("Verify backend administrator access first.");
      if (!confirmed) throw new Error("Read and confirm the transaction scope before requesting a wallet signature.");
      const provider = phantomProvider();
      if (!provider || !provider.publicKey) throw new Error("Connect the designated Phantom wallet first.");
      const address = provider.publicKey.toBase58?.() || String(provider.publicKey);
      if (address !== EXPECTED_AUTHORITY || address !== walletAddress) throw new Error("The connected Phantom wallet changed. Reconnect and verify the designated authority.");
      const connection = new Connection(MAINNET_RPC, { commitment: "finalized", confirmTransactionInitialTimeout: 20000 });
      const [genesisHash, rentExemptLamports, latestBlockhash] = await Promise.all([
        connection.getGenesisHash(),
        connection.getMinimumBalanceForRentExemption(82, "finalized"),
        connection.getLatestBlockhash("finalized"),
      ]);
      if (genesisHash !== SOLANA_MAINNET_GENESIS_HASH) throw new Error("RPC genesis hash does not match Solana Mainnet-beta.");
      const result = await prepareSolanaMainnetBalmzMint({
        clusterGenesisHash: genesisHash,
        authorityAddress: EXPECTED_AUTHORITY,
        distributionOwnerAddress: EXPECTED_AUTHORITY,
        rentExemptLamports,
        recentBlockhash: latestBlockhash.blockhash,
        provider,
      });
      setSignedMint({ ...result, rentExemptLamports, lastValidBlockHeight: latestBlockhash.lastValidBlockHeight });
      setNotice("Wallet signature captured locally. Status: SIGNED — NOT BROADCAST. The mint does not yet exist on Mainnet.");
    } catch (cause) {
      setError(cause.message || "Mint transaction preparation or wallet signing failed.");
    } finally { setBusy(false); }
  }

  async function copySignedTransaction() {
    if (!signedMint?.signedTransactionBase64) return;
    try {
      await navigator.clipboard.writeText(signedMint.signedTransactionBase64);
      setNotice("Signed transaction bytes copied. They have not been broadcast.");
    } catch { setError("Clipboard unavailable. The signed transaction remains visible for manual copying."); }
  }

  if (!adminVerified) return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head"><div><h2>BALMZ-SOL Mainnet mint preparation</h2><span>Admin-only · wallet review and signing only · no broadcast.</span></div>
      <button type="button" className="secondary" disabled={busy} onClick={verifyAdmin}>{busy ? "Verifying…" : "Verify admin access"}</button>
    </div>
    {adminChecked && !adminVerified && <p className="feature-error">Administrator authorization was not confirmed. Mint controls remain hidden.</p>}
    {error && <div className="feature-error" role="alert">{error}</div>}
    <p className="security-note">The backend must authorize the administrator before any mint-preparation controls are shown.</p>
  </article>;

  return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head"><div><h2>BALMZ-SOL Mainnet mint preparation</h2><span>Administrator verified · Phantom signs locally · broadcast is deliberately disabled.</span></div>
      <button type="button" className="secondary" disabled={busy} onClick={connectPhantom}>Connect designated Phantom</button>
    </div>
    {error && <div className="feature-error" role="alert">{error}</div>}
    {notice && <div className="security-note" role="status">{notice}</div>}
    <div className="tool-row"><div><b>Cluster</b><small>Solana Mainnet-beta · canonical genesis hash verified against live RPC</small></div></div>
    <div className="tool-row"><div><b>Mint authority / distribution owner</b><small>{EXPECTED_AUTHORITY}</small><small>Connected wallet: {walletAddress || "Not connected or not verified"}</small></div></div>
    <div className="tool-row"><div><b>Fixed supply</b><small>{BALMZ_SOLANA_MAINNET_SUPPLY.toLocaleString("en-US")} BALMZ-SOL · 9 decimals · initial tranche remains 1B within this 10B allocation</small></div></div>
    {signedMint && <div className="tool-list">
      <div className="tool-row"><div><b>New mint address (prepared, not deployed)</b><small>{signedMint.mintAddress}</small></div></div>
      <div className="tool-row"><div><b>Distribution token account</b><small>{signedMint.distributionTokenAccount}</small></div></div>
      <div className="tool-row"><div><b>Mint-account rent quote</b><small>{signedMint.rentExemptLamports.toLocaleString("en-US")} lamports</small></div></div>
      <div className="tool-row"><div><b>Blockhash last valid height</b><small>{signedMint.lastValidBlockHeight.toLocaleString("en-US")}</small></div></div>
      <div className="tool-row"><div><b>Transaction state</b><small>Signed locally · not broadcast · no Mainnet mint deployment has occurred</small></div></div>
      <button type="button" className="secondary" onClick={copySignedTransaction}>Copy signed transaction bytes</button>
      <textarea readOnly rows={4} value={signedMint.signedTransactionBase64} aria-label="Signed transaction base64" />
      <p className="security-note">The mint keypair is ephemeral in this browser session. Preserve the signed transaction and any required mint-account signer material securely; this helper intentionally does not export secret keys. The transaction expires after its blockhash window and must be freshly prepared if it expires.</p>
    </div>}
    <label className="security-note" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      I reviewed the Mainnet cluster, designated authority, exact 10B supply, distribution account, rent and transaction expiry. I understand that Phantom signing does not deploy the mint and this workflow will not broadcast.
    </label>
    <button type="button" className="primary" disabled={busy || !confirmed || !walletAddress || Boolean(signedMint)} onClick={prepareAndSign}>
      {busy ? "Preparing wallet review…" : "Prepare and request Phantom signature"}
    </button>
    <p className="presale-warning"><b>No broadcast. No payments.</b> This workflow only requests a local wallet signature. It does not call sendTransaction, sendRawTransaction, or any broadcast endpoint. Keep presale intent, settlement, delivery and release controls disabled.</p>
  </article>;
}
