import { useRef, useState } from "react";
import { formatEther } from "ethers";
import { getNeonAccessToken } from "./auth-client.js";
import { isUsableNeonAccessToken } from "./neon-token.js";
import BALMZ_TOKEN_ARTIFACT from "./generated/balmz-token-artifact.json";
import {
  BALMZ_APPROVED_EVM_DEPLOYER,
  prepareBalmzEvmWalletDeployment,
  submitBalmzEvmWalletDeployment,
} from "./balmz-evm-wallet-deployment.js";

function okxEvmProvider() {
  if (window.okxwallet?.request) return window.okxwallet;
  const injected = window.ethereum;
  const providers = Array.isArray(injected?.providers) ? injected.providers : [injected];
  return providers.find(provider => provider?.isOkxWallet && typeof provider.request === "function") || null;
}

async function adminAuthHeaders(accessToken) {
  if (String(accessToken || "").startsWith("wwpin_")) return { Authorization: "Bearer " + accessToken };
  const freshToken = await getNeonAccessToken({ forceRefresh: true });
  const token = freshToken || (isUsableNeonAccessToken(accessToken) ? accessToken : "");
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  return { Authorization: "Bearer " + token };
}

function bnb(value) {
  try { return Number(formatEther(BigInt(value))).toLocaleString("en-US", { maximumFractionDigits: 6 }); }
  catch { return "Unavailable"; }
}

export default function BalmzBnbMainnetDeployPanel({ accessToken, apiBaseUrl }) {
  const providerRef = useRef(null);
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");
  const [chainId, setChainId] = useState("");
  const [preflight, setPreflight] = useState(null);
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [deployment, setDeployment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function verifyAdmin() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/admin/balmz/presale/deliveries?state=active", {
        cache: "no-store", headers: await adminAuthHeaders(accessToken),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Administrator authorization is required.");
      setAdminVerified(true);
      setAdminChecked(true);
      setNotice("Backend administrator authorization verified. Deployment still requires a separate wallet confirmation.");
    } catch (cause) {
      setAdminVerified(false); setAdminChecked(true);
      setError(cause.message || "Could not verify administrator authorization.");
    } finally { setBusy(false); }
  }

  async function connectWallet() {
    setBusy(true); setError(""); setNotice(""); setPreflight(null); setDeployment(null);
    try {
      if (!adminVerified) throw new Error("Verify backend administrator access first.");
      const provider = okxEvmProvider();
      if (!provider) throw new Error("Open this page in the OKX Wallet browser or connect an OKX EVM wallet. Other injected wallets are not accepted for this deployment.");
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const address = Array.isArray(accounts) ? String(accounts[0] || "") : "";
      const activeChain = String(await provider.request({ method: "eth_chainId" }) || "").toLowerCase();
      setWalletAddress(address);
      setChainId(activeChain);
      providerRef.current = provider;
      if (address.toLowerCase() !== BALMZ_APPROVED_EVM_DEPLOYER) {
        throw new Error("Connected OKX address does not match the reviewed BALMZ deployer. No transaction was prepared.");
      }
      if (activeChain !== "0x38") {
        setNotice("Wallet connected. Switch OKX to BNB Smart Chain Mainnet (chain ID 56), then reconnect to run preflight.");
        return;
      }
      const checked = await prepareBalmzEvmWalletDeployment({ provider, artifact: BALMZ_TOKEN_ARTIFACT });
      setPreflight(checked);
      setNotice("Read-only BNB preflight passed. Review the estimated gas and exact 10B supply before authorizing deployment.");
    } catch (cause) {
      setError(cause.message || "OKX wallet connection or BNB preflight failed.");
    } finally { setBusy(false); }
  }

  async function switchToBnb() {
    setBusy(true); setError(""); setNotice("");
    try {
      const provider = providerRef.current || okxEvmProvider();
      if (!provider) throw new Error("Connect OKX Wallet first.");
      await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] });
      const activeChain = String(await provider.request({ method: "eth_chainId" }) || "").toLowerCase();
      setChainId(activeChain);
      if (activeChain !== "0x38") throw new Error("OKX did not switch to BNB Smart Chain Mainnet.");
      const checked = await prepareBalmzEvmWalletDeployment({ provider, artifact: BALMZ_TOKEN_ARTIFACT });
      setPreflight(checked);
      setNotice("BNB Mainnet preflight passed. No deployment transaction has been signed or sent.");
    } catch (cause) {
      setError(cause.message || "Could not switch to BNB Chain.");
    } finally { setBusy(false); }
  }

  async function deploy() {
    setBusy(true); setError(""); setNotice("");
    try {
      if (!adminVerified) throw new Error("Administrator authorization is required.");
      if (!preflight || !ownerConfirmed) throw new Error("Complete the read-only preflight and confirm the exact deployment scope first.");
      const provider = providerRef.current;
      if (!provider) throw new Error("Reconnect the designated OKX wallet and repeat preflight.");
      const result = await submitBalmzEvmWalletDeployment({
        provider,
        artifact: BALMZ_TOKEN_ARTIFACT,
        preflight,
        ownerConfirmed: true,
      });
      setDeployment(result);
      setNotice("BNB deployment transaction mined and contract state checked by the connected wallet RPC. Independent second-provider verification and backend registration are still required.");
    } catch (cause) {
      setError(cause.message || "BNB deployment did not complete.");
    } finally { setBusy(false); }
  }

  if (!adminVerified) return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head">
      <div><h2>BALMZ-BNB Mainnet deployment</h2><span>Admin-only · OKX wallet signing · fixed 10B supply.</span></div>
      <button type="button" className="secondary" disabled={busy} onClick={verifyAdmin}>{busy ? "Verifying…" : "Verify admin access"}</button>
    </div>
    {adminChecked && !adminVerified && <p className="feature-error" role="alert">Administrator authorization was not confirmed. Deployment controls remain hidden.</p>}
    {error && <div className="feature-error" role="alert">{error}</div>}
    <p className="security-note">The deployment interface is restricted by the backend administrator role. It never requests or handles a private key.</p>
  </article>;

  return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head">
      <div><h2>BALMZ-BNB Mainnet deployment</h2><span>BNB Smart Chain · chain ID 56 · OKX wallet controlled.</span></div>
      <button type="button" className="secondary" disabled={busy || Boolean(deployment)} onClick={connectWallet}>{busy ? "Checking…" : "Connect OKX and preflight"}</button>
    </div>
    {error && <div className="feature-error" role="alert">{error}</div>}
    {notice && <div className="security-note" role="status">{notice}</div>}
    <div className="tool-row"><div><b>Approved deployer</b><small>{BALMZ_APPROVED_EVM_DEPLOYER}</small><small>Connected wallet: {walletAddress || "Not connected"}</small></div><strong>{chainId === "0x38" ? "BNB Mainnet" : "Network check required"}</strong></div>
    <div className="tool-row"><div><b>Fixed token allocation</b><small>BALMZ Token · BALMZ · 18 decimals</small></div><strong>10,000,000,000 BALMZ</strong></div>
    <div className="security-note">BNB receives exactly 10B BALMZ. Ethereum's separate 1B vesting reserve is not created on BNB. Do not reuse the Ethereum contract address.</div>
    {chainId && chainId !== "0x38" && <button type="button" className="secondary" disabled={busy} onClick={switchToBnb}>Switch OKX to BNB Mainnet</button>}
    {preflight && !deployment && <>
      <div className="tool-list">
        <div className="tool-row"><div><b>Read-only deployment preflight</b><small>Chain ID {preflight.chainId} · signer matched · bytecode fixed for this build</small></div><strong className="positive">PASS</strong></div>
        <div className="tool-row"><div><b>Estimated maximum gas cost</b><small>Buffered by 20%</small></div><strong>{bnb(preflight.estimatedMaximumCost)} BNB</strong></div>
        <div className="tool-row"><div><b>Available native balance</b><small>Current OKX wallet balance</small></div><strong>{bnb(preflight.nativeBalance)} BNB</strong></div>
      </div>
      <label className="security-note" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <input type="checkbox" checked={ownerConfirmed} onChange={event => setOwnerConfirmed(event.target.checked)} />
        I authorize deploying the reviewed BALMZ contract on BNB Chain Mainnet from the displayed OKX address, with exactly 10,000,000,000 BALMZ at 18 decimals. I understand this consumes BNB gas and creates an irreversible on-chain contract.
      </label>
      <button type="button" className="primary" disabled={busy || !ownerConfirmed} onClick={deploy}>{busy ? "Waiting for OKX confirmation…" : "Authorize and deploy BALMZ on BNB"}</button>
    </>}
    {deployment && <div className="tool-list">
      <div className="tool-row"><div><b>BNB token contract</b><small>{deployment.tokenAddress}</small><a href={"https://bscscan.com/address/" + deployment.tokenAddress} target="_blank" rel="noopener noreferrer">Open BscScan ↗</a></div><strong>Created</strong></div>
      <div className="tool-row"><div><b>Deployment transaction</b><small>{deployment.transactionHash}</small><a href={"https://bscscan.com/tx/" + deployment.transactionHash} target="_blank" rel="noopener noreferrer">Open transaction ↗</a></div><strong>{deployment.blockNumber ? "Mined" : "Submitted"}</strong></div>
      <div className="tool-row"><div><b>On-chain state read by wallet RPC</b><small>{deployment.totalSupply} BALMZ · {deployment.decimals} decimals</small></div><strong>{deployment.stateVerified ? "State matched" : "Not verified"}</strong></div>
      <p className="security-note">This result is not yet an independent two-RPC verification. Keep BNB registry status pending and do not enable balances, presale, delivery or public launch until an independent provider confirms chain ID 56, bytecode, name, symbol, decimals and exact supply.</p>
    </div>}
    <p className="presale-warning">No presale or delivery settings are changed by this deployment. Do not share private keys, seed phrases, PINs or OTPs.</p>
  </article>;
}
