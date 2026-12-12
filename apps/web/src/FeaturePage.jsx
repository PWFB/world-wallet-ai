import { validateTransferDestination } from "./wallet-transfer-validation.js";
import { validateWalletListResponse } from "./wallet-list-response.js";
import { validateWalletActivationResponse } from "./wallet-activation-response.js";
import { validateWalletAddressAttachResponse } from "./wallet-address-attach-response.js";
import { lazy, useEffect, useRef, useState } from "react";
import { getNeonAccessToken } from "./auth-client.js";
import { isUsableNeonAccessToken } from "./neon-token.js";
import { isTestnetNetwork } from "./network-selection.js";
import { discoverEip6963Providers, networkForEvmChain, withProviderTimeout } from "./eip6963-wallets.js";
import { collectWalletConnectAccounts, mergeWalletConnectConnections } from "./walletconnect-evm.js";
import { formatTokenAmountExact } from "./token-amount.js";
import { validateWalletAddressBalanceResponse } from "./wallet-address-balance.js";
import { validatePortfolioRefreshResponse } from "./portfolio-refresh-response.js";
import { signPreparedSolanaDelivery } from "./solana-delivery-wallet.js";
import { getBalmzEthereumQuote, isSupportedBalmzConvertPair, BALMZ_WETH_UNISWAP_V3_POOL } from "./balmz-convert.js";

const BalmzMainnetMintAdminPanel = lazy(() => import("./BalmzMainnetMintAdminPanel.jsx"));
const BalmzBnbMainnetDeployPanel = lazy(() => import("./BalmzBnbMainnetDeployPanel.jsx"));
const WalletVault = lazy(() => import("./WalletVault.jsx"));
const ContractTools = lazy(() => import("./ContractTools.jsx"));
const WalletSafetyLayer = lazy(() => import("./WalletSafetyLayer.jsx"));
const OKXWalletInspector = lazy(() => import("./OKXWalletInspector.jsx"));
const TokenInteractionAudit = lazy(() => import("./TokenInteractionAudit.jsx"));
const FreeBalmzMining = lazy(() => import("./FreeBalmzMining.jsx"));
const MainnetReturnCenter = lazy(() => import("./MainnetReturnCenter.jsx"));
const ActivityTrace = lazy(() => import("./ActivityTrace.jsx"));
const WalletWizard = lazy(() => import("./WalletWizard.jsx"));
const BalmzAI = lazy(() => import("./BalmzAI.jsx"));
const ReceiptCenter = lazy(() => import("./ReceiptCenter.jsx"));

const ASSET_LOGO_URLS = {
  BTC: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/btc.png",
  ETH: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/eth.png",
  BNB: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/bnb.png",
  USDT: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/usdt.png",
  USDC: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/usdc.png",
  SOL: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/sol.png",
  XRP: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/xrp.png",
  ADA: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/ada.png",
  LTC: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/ltc.png",
  DOGE: "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/doge.png",
  // Network-qualified symbols use the same underlying token logo.
  "USDT-BNB": "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/usdt.png",
};
const BALMZ_LOGO_URL = "https://raw.githubusercontent.com/PWFB/world-wallet-ai/assets/balmz-solana-devnet-logo/tools/balmz-solana-devnet/balmz-logo.png";

function AssetIcon({ symbol, fallback = "•" }) {
  const normalizedSymbol = String(symbol || "").trim().toUpperCase();
  const logoUrl = normalizedSymbol.startsWith("BALMZ")
    ? BALMZ_LOGO_URL
    : ASSET_LOGO_URLS[normalizedSymbol];
  return <span className={"asset-icon coin-icon coin-" + String(symbol || "").toLowerCase()}>
    {logoUrl ? <><img src={logoUrl} alt="" width="28" height="28" loading="lazy" style={{ objectFit: "contain", borderRadius: "50%" }} onError={event => { event.currentTarget.style.display = "none"; if (event.currentTarget.nextElementSibling) event.currentTarget.nextElementSibling.style.display = "grid"; }} /><span aria-hidden="true" style={{ display: "none" }}>{fallback}</span></> : fallback}
  </span>;
}

const money = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "Unavailable" : `${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const number = value => Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 4 });



const PORTFOLIO_REFRESH_REQUEST_TIMEOUT_MS = 20000;

async function fetchPortfolioRefreshWithTimeout(url, options = {}, operation = "Portfolio refresh request") {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), PORTFOLIO_REFRESH_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json();
    return { response, data };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(operation + " timed out after 20 seconds. Portfolio data is unavailable; retry when the API or RPC connection is stable.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const WALLET_LIST_REQUEST_TIMEOUT_MS = 20000;

async function fetchWalletListWithTimeout(url, options = {}, operation = "Wallet list request") {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), WALLET_LIST_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let data = {};
    try {
      data = await response.json();
    } catch (error) {
      // Preserve aborts during body parsing so the 20-second deadline covers the full request.
      if (controller.signal.aborted || error?.name === "AbortError") throw error;
    }
    return { response, data };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(operation + " timed out after 20 seconds. The saved wallet data is unavailable; retry when the API connection is stable.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}


const WALLET_MUTATION_REQUEST_TIMEOUT_MS = 20000;

async function fetchWalletMutationWithTimeout(url, options = {}, operation = "Wallet operation") {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), WALLET_MUTATION_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(operation + " timed out after 20 seconds. The server outcome may be unknown; refresh Wallets before retrying to avoid duplicate actions.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const WALLET_ADDRESS_BALANCE_TIMEOUT_MS = 20000;

async function fetchWalletAddressBalanceWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), WALLET_ADDRESS_BALANCE_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json();
    return { response, data };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Wallet address balance request timed out after 20 seconds. Balance remains unavailable; retry after checking network or RPC connectivity.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function walletAuthHeaders(accessToken, extra = {}) {
  // A PIN-session token is already the app's second-factor bearer. Never
  // replace it with a first-factor Neon token during refresh.
  if (String(accessToken || "").startsWith("wwpin_")) {
    return { ...extra, Authorization: "Bearer " + accessToken };
  }
  const freshToken = await getNeonAccessToken({ forceRefresh: true });
  const token = freshToken || (isUsableNeonAccessToken(accessToken) ? accessToken : "");
  return { ...extra, ...(token ? { Authorization: "Bearer " + token } : {}) };
}

function transactionExplorerUrl(transaction) {
  const hash = String(transaction?.tx_hash || transaction?.transaction_hash || "").trim();
  if (!hash) return "";
  const network = String(transaction?.network || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const evmHash = /^0x[a-f0-9]{64}$/i.test(hash);
  const hexHash = /^[a-f0-9]{64}$/i.test(hash);
  const solanaSignature = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash);

  if (network === "ethereum" || network === "bnb" || network === "sepolia" || network === "polygon") {
    if (!evmHash) return "";
    if (network === "bnb") return `https://bscscan.com/tx/${encodeURIComponent(hash)}`;
    if (network === "sepolia") return `https://sepolia.etherscan.io/tx/${encodeURIComponent(hash)}`;
    if (network === "polygon") return `https://polygonscan.com/tx/${encodeURIComponent(hash)}`;
    return `https://etherscan.io/tx/${encodeURIComponent(hash)}`;
  }
  if (network === "solana_mainnet" || network === "solana_devnet") {
    if (!solanaSignature) return "";
    const cluster = network === "solana_devnet" ? "?cluster=devnet" : "";
    return `https://explorer.solana.com/tx/${encodeURIComponent(hash)}${cluster}`;
  }
  if (network === "bitcoin" || network === "litecoin" || network === "dogecoin") {
    if (!hexHash) return "";
    if (network === "litecoin") return `https://blockchair.com/litecoin/transaction/${encodeURIComponent(hash)}`;
    if (network === "dogecoin") return `https://blockchair.com/dogecoin/transaction/${encodeURIComponent(hash)}`;
    return `https://blockstream.info/tx/${encodeURIComponent(hash)}`;
  }
  if (network === "xrp" || network === "cardano") {
    if (!hexHash) return "";
    return network === "xrp"
      ? `https://xrpscan.com/tx/${encodeURIComponent(hash)}`
      : `https://cardanoscan.io/transaction/${encodeURIComponent(hash)}`;
  }
  return "";
}

function tokenExplorerUrl(transaction) {
  const asset = String(transaction?.asset || transaction?.symbol || "").toUpperCase();
  const network = String(transaction?.network || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const contract = String(transaction?.token_contract_address || transaction?.contract_address || "").trim();
  if (contract && /^0x[a-fA-F0-9]{40}$/.test(contract)) {
    return network === "sepolia" || asset === "BALMZ-SEP" ? `https://sepolia.etherscan.io/token/${contract}`
      : network === "bnb" ? `https://bscscan.com/token/${contract}`
      : network === "polygon" ? `https://polygonscan.com/token/${contract}` : `https://etherscan.io/token/${contract}`;
  }
  if (asset === "BALMZ-SEP") return "https://sepolia.etherscan.io/";
  if (asset === "BALMZ") return "https://etherscan.io/tokens";
  return "";
}

const RECEIVE_ASSET_OPTIONS = [
  { symbol: "SOL", name: "Solana" },
  { symbol: "BTC", name: "Bitcoin" },
  { symbol: "ETH", name: "Ethereum" },
  { symbol: "BNB", name: "BNB" },
  { symbol: "POL", name: "Polygon" },
  { symbol: "USDT", name: "Tether USD" },
  { symbol: "USDC", name: "USD Coin" },
  { symbol: "USDT-BNB", name: "Tether USD (BNB Chain)" },
  { symbol: "BALMZ", name: "BALMZ" },
  { symbol: "BALMZ-SEP", name: "BALMZ (Sepolia testnet)" },
  { symbol: "BALMZ-SOL-DEVNET", name: "BALMZ (Solana Devnet testnet)" },
];

const networksForAsset = symbol => ({
  BTC: [{ value: "bitcoin", label: "Bitcoin" }],
  ETH: [{ value: "ethereum", label: "Ethereum Mainnet" }],
  BNB: [{ value: "bnb", label: "BNB Chain" }],
  SOL: [{ value: "solana_mainnet", label: "Solana Mainnet" }],
  USDT: [{ value: "ethereum", label: "Ethereum Mainnet" }, { value: "bnb", label: "BNB Chain" }],
  USDC: [{ value: "ethereum", label: "Ethereum Mainnet" }, { value: "bnb", label: "BNB Chain" }],
  "USDT-BNB": [{ value: "bnb", label: "BNB Chain" }],
  BALMZ: [{ value: "ethereum", label: "Ethereum Mainnet" }],
  "BALMZ-SEP": [{ value: "sepolia", label: "Ethereum Sepolia (testnet)" }],
  "BALMZ-SOL-DEVNET": [{ value: "solana_devnet", label: "Solana Devnet (testnet)" }],
}[symbol] || []);

const receiveNetworksForAsset = symbol => symbol === "POL"
  ? [{ value: "polygon", label: "Polygon PoS Mainnet" }]
  : networksForAsset(symbol);

function getSavedExternalConnections() {
  try {
    const saved = JSON.parse(localStorage.getItem("world_wallet_external_connections_v2") || "[]");
    const legacy = JSON.parse(localStorage.getItem("world_wallet_external_connection_v1") || "null");
    const list = [...(Array.isArray(saved) ? saved : []), ...(legacy ? [legacy] : [])];
    return list.filter(item => {
      if (!item?.address) return false;
      const evm = /^0x[a-fA-F0-9]{40}$/.test(item.address) &&
        [1, 56, 137, 11155111].includes(Number(item.chainId));
      const solana = item.namespace === "solana" &&
        item.network === "solana_mainnet" &&
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.address);
      return evm || solana;
    }).filter((item, index, all) => all.findIndex(other =>
      String(other.walletId || "") === String(item.walletId || "") &&
      String(other.providerId || other.provider || "").toLowerCase() === String(item.providerId || item.provider || "").toLowerCase() &&
      String(other.namespace || "eip155") === String(item.namespace || "eip155") &&
      (item.namespace === "solana" ? other.network === item.network : Number(other.chainId) === Number(item.chainId)) &&
      String(other.address || "").toLowerCase() === String(item.address || "").toLowerCase()
    ) === index);
  } catch { return []; }
}
function getLocalExternalReceiveAddress(walletId = "") {
  if (!walletId) return [];
  return getSavedExternalConnections().filter(connection => String(connection.walletId || "") === String(walletId)).map(connection => {
    const chainId = Number(connection.chainId);
    const network = connection.namespace === "solana" && connection.network === "solana_mainnet"
      ? "solana_mainnet"
      : ({ 1: "ethereum", 56: "bnb", 137: "polygon", 11155111: "sepolia" })[chainId];
    return { network, address: connection.address, label: connection.label || "Connected external wallet", local: true, walletId };
  }).filter(item => item.network);
}
function getLocalVaultReceiveAddress(walletId = "", userId = "") {
  if (!walletId || !userId) return [];
  try {
    const saved = JSON.parse(localStorage.getItem("world_wallet_encrypted_vault_v1") || "[]");
    if (!Array.isArray(saved)) return [];
    const entry = saved.find(item => {
      const serverWalletId = item?.serverWalletId || (String(item?.walletId || "").startsWith("wallet_") ? item.walletId : "");
      const ownerMatches = item?.ownerUserId ? Boolean(userId) && String(item.ownerUserId) === String(userId) : true;
      return String(serverWalletId) === String(walletId) && ownerMatches;
    });
    if (!entry) return [];
    const addressSet = entry.addresses && typeof entry.addresses === "object"
      ? entry.addresses
      : { [entry.network || "ethereum"]: entry.address };
    return Object.entries(addressSet).filter(([network, address]) =>
      ["ethereum", "bnb", "polygon", "bitcoin", "solana_mainnet", "sepolia", "solana_devnet"].includes(network) && typeof address === "string" && address.length
    ).map(([network, address]) => ({
      network,
      address,
      label: (entry.name || "Wallet") + " · ID " + (entry.walletNumber || "legacy"),
      walletNumber: entry.walletNumber || "",
      walletId: entry.walletId,
      local: true,
      generated: true,
    }));
  } catch { return []; }
}
function getLocalReceiveAddresses(walletId = "", userId = "") {
  return [...getLocalVaultReceiveAddress(walletId, userId), ...getLocalExternalReceiveAddress(walletId)]
    .filter((item, index, all) => all.findIndex(other =>
      other.network === item.network && String(other.address).toLowerCase() === String(item.address).toLowerCase()
    ) === index);
}

function WalletManager({ accessToken, apiBaseUrl, setActive, onSelectAsset, onTransactionsUpdated, onWalletUpdated, externalProvider, externalAccount, externalChainId, accountUserId = "" }) {
  const [wallets, setWallets] = useState([]);
  const [walletName, setWalletName] = useState("");
  const [walletId, setWalletId] = useState("");
  const [walletAddresses, setWalletAddresses] = useState([]);
  const [addressesLoadedForWallet, setAddressesLoadedForWallet] = useState("");
  const externalAttachRef = useRef(new Set());
  const adminDefaultAttachRef = useRef(new Set());
  const walletConnectProviderRef = useRef(null);
  const walletConnectListenersRef = useRef(null);
  const walletConnectSessionWalletIdRef = useRef("");
  const [network, setNetwork] = useState("ethereum");
  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("primary");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [addressBalances, setAddressBalances] = useState({});
  const [verificationBusy, setVerificationBusy] = useState("");
  const balanceRequestGeneration = useRef(0);
  const walletLoadGeneration = useRef(0);
  const walletSwitchGeneration = useRef(0);
  const walletLoadContextRef = useRef("");
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [discoveredWallets, setDiscoveredWallets] = useState([]);
  const [discoveringWallets, setDiscoveringWallets] = useState(false);
  const [showWalletPicker, setShowWalletPicker] = useState(false);
  const [localEntries, setLocalEntries] = useState(() => { try { const v = JSON.parse(localStorage.getItem("world_wallet_encrypted_vault_v1") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } });

  useEffect(() => { const refreshLocal = () => { try { const v = JSON.parse(localStorage.getItem("world_wallet_encrypted_vault_v1") || "[]"); setLocalEntries(Array.isArray(v) ? v : []); } catch { setLocalEntries([]); } }; window.addEventListener("world-wallet-local-vault-updated", refreshLocal); window.addEventListener("storage", refreshLocal); return () => { window.removeEventListener("world-wallet-local-vault-updated", refreshLocal); window.removeEventListener("storage", refreshLocal); }; }, []);

  const loadAddresses = async (id, generation = walletLoadGeneration.current) => {
    if (!id) {
      if (generation === walletLoadGeneration.current) {
        setWalletAddresses([]);
        setAddressesLoadedForWallet("");
      }
      return true;
    }
    try {
      const { response, data } = await fetchWalletListWithTimeout(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(id) + "/addresses",
        { headers: await walletAuthHeaders(accessToken) },
        "Saved address list request"
      );
      if (generation !== walletLoadGeneration.current) return false;
      const responseMatchesWallet = response.ok &&
        String(data.wallet_id || "") === String(id) &&
        Array.isArray(data.addresses);
      setWalletAddresses(responseMatchesWallet ? data.addresses.filter(item =>
        item && typeof item === "object" &&
        typeof item.address === "string" && item.address.trim() &&
        typeof item.network === "string" && item.network.trim()
      ) : []);
      setAddressesLoadedForWallet(responseMatchesWallet ? id : "");
      return responseMatchesWallet;
    } catch (error) {
      if (generation !== walletLoadGeneration.current) return false;
      setWalletAddresses([]);
      setAddressesLoadedForWallet("");
      setMessage(error?.message || "Saved address list is unavailable. Retry the Wallets refresh.");
      return false;
    }
  };

  const loadWallets = async () => {
    const generation = ++walletLoadGeneration.current;
    const context = String(accountUserId || accessToken || "");
    if (walletLoadContextRef.current !== context) {
      walletLoadContextRef.current = context;
      balanceRequestGeneration.current += 1;
      setWallets([]);
      setWalletId("");
      setWalletAddresses([]);
      setAddressesLoadedForWallet("");
      setAddressBalances({});
    }
    setBusy(true);
    try {
      const { response, data } = await fetchWalletListWithTimeout(
        apiBaseUrl + "/api/v1/wallets",
        { headers: await walletAuthHeaders(accessToken) },
        "Wallet list request"
      );
      if (generation !== walletLoadGeneration.current) return { loaded: false, stale: true, addressesLoaded: false };
      if (!response.ok) throw new Error(data.detail || "Unable to load wallets.");
      const { wallets: nextWallets, activeWalletId: activeId } = validateWalletListResponse(data);
      setWallets(nextWallets);
      setWalletId(activeId);
      const addressesLoaded = await loadAddresses(activeId, generation);
      if (generation !== walletLoadGeneration.current) return { loaded: false, stale: true, addressesLoaded: false };
      return { loaded: true, stale: false, addressesLoaded, activeWalletId: activeId };
    } catch (error) {
      if (generation !== walletLoadGeneration.current) return { loaded: false, stale: true, addressesLoaded: false };
      setWallets([]);
      setWalletId("");
      setWalletAddresses([]);
      setAddressesLoadedForWallet("");
      setMessage(error.message || "Unable to load wallets.");
      return { loaded: false, stale: false, addressesLoaded: false, error: error.message || "Unable to load wallets." };
    } finally {
      if (generation === walletLoadGeneration.current) setBusy(false);
    }
  };

  useEffect(() => {
    loadWallets();
    return () => {
      walletLoadGeneration.current += 1;
      balanceRequestGeneration.current += 1;
      walletSwitchGeneration.current += 1;
    };
  }, [accessToken, accountUserId]);

  // Restore the owner-supplied OKX Mainnet address only for the configured backend admin.
  // The server enforces the admin identity and stores this address as unverified; this
  // does not make it balance-eligible until the user completes the wallet signature.
  useEffect(() => {
    if (!walletId || addressesLoadedForWallet !== walletId || !accessToken) return undefined;
    const attemptKey = String(accountUserId || "account") + ":" + String(walletId);
    if (adminDefaultAttachRef.current.has(attemptKey)) return undefined;
    adminDefaultAttachRef.current.add(attemptKey);
    let cancelled = false;
    (async () => {
      const response = await fetch(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses/admin-default",
        { method: "POST", headers: await walletAuthHeaders(accessToken) }
      );
      const data = await response.json().catch(() => ({}));
      // Non-admin accounts intentionally receive no details about this admin-only restore.
      if (response.status === 403) return;
      if (!response.ok) throw new Error(data.detail || "The configured OKX Mainnet address could not be restored.");
      if (cancelled) return;
      if (data.status === "already_attached_elsewhere") {
        setMessage("The OKX Ethereum Mainnet address is already attached to another wallet in this account. It was not duplicated.");
        return;
      }
      if (data.status === "attached" || data.status === "already_attached") {
        await loadAddresses(walletId);
        if (!cancelled && data.address?.ownership_verified !== true) {
          setMessage("OKX Ethereum Mainnet address attached to the active wallet. Verify ownership to enable verified Mainnet balances. No transaction was sent.");
        }
      }
    })().catch(error => {
      adminDefaultAttachRef.current.delete(attemptKey);
      if (!cancelled) setMessage(error?.message || "Unable to restore the configured OKX Mainnet address.");
    });
    return () => { cancelled = true; };
  }, [walletId, addressesLoadedForWallet, accessToken, apiBaseUrl, accountUserId]);

  // Attach every saved external EVM address to its matching network on the active wallet.
  // Removing an external wallet session does not erase saved public receiving addresses.
  useEffect(() => {
    if (!walletId || addressesLoadedForWallet !== walletId) return;
    const connections = getSavedExternalConnections().filter(connection => String(connection.walletId || "") === String(walletId));
    const networkByChain = { 1: "ethereum", 56: "bnb", 137: "polygon", 11155111: "sepolia" };
    let cancelled = false;
    (async () => {
      for (const connection of connections) {
        const externalNetwork = connection.namespace === "solana" && connection.network === "solana_mainnet"
          ? "solana_mainnet"
          : networkByChain[Number(connection.chainId)];
        if (!externalNetwork || !connection.address) continue;
        if (walletAddresses.some(item => item.network === externalNetwork && String(item.address || "").toLowerCase() === connection.address.toLowerCase())) continue;
        const attachKey = walletId + ":" + externalNetwork + ":" + connection.address.toLowerCase();
        if (externalAttachRef.current.has(attachKey)) continue;
        externalAttachRef.current.add(attachKey);
        try {
          const response = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses", {
            method: "POST",
            headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
            body: JSON.stringify({ network: externalNetwork, address: connection.address, label: connection.label || "external wallet" }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.detail || "External wallet address could not be attached.");
          validateWalletAddressAttachResponse(data, walletId, externalNetwork, connection.address);
          if (cancelled) return;
          await loadAddresses(walletId);
        } catch (error) {
          externalAttachRef.current.delete(attachKey);
          if (!cancelled) setMessage(error?.message || "Could not attach a connected external wallet address.");
        }
      }
      if (!cancelled) {
        try {
          await refreshActiveWallet(() => !cancelled);
        } catch (error) {
          if (!cancelled) setMessage("Addresses are saved; wallet refresh can be retried: " + (error?.message || "unavailable"));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [walletId, addressesLoadedForWallet, walletAddresses, accessToken, apiBaseUrl]);
  const refreshActiveWallet = async (shouldApply = () => true) => {
    const { response, data } = await fetchWalletMutationWithTimeout(apiBaseUrl + "/api/v1/wallet/refresh", { method: "POST", headers: await walletAuthHeaders(accessToken) }, "Active wallet refresh");
    if (!shouldApply()) return false;
    if (!response.ok) throw new Error(data.detail || "Wallet refresh failed.");
    onWalletUpdated?.({ wallet: data.wallet, assets: data.assets || [], updates: data.updates || [] });
    onTransactionsUpdated?.(data.transactions || []);
    return true;
  };

  const createWallet = async () => {
    const name = walletName.trim();
    if (!name) return setMessage("Enter a wallet name.");
    const operationGeneration = ++walletSwitchGeneration.current;
    const isCurrentOperation = () => operationGeneration === walletSwitchGeneration.current;
    setBusy(true); setMessage("");
    let created = false;
    try {
      const { response, data } = await fetchWalletMutationWithTimeout(apiBaseUrl + "/api/v1/wallets", {
        method: "POST",
        headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name }),
      }, "Wallet creation");
      if (!isCurrentOperation()) return;
      if (!response.ok) throw new Error(data.detail || "Unable to create wallet.");
      created = true;
      setWalletName("");
      const reloadResult = await loadWallets();
      if (!isCurrentOperation()) return;
      if (!reloadResult?.loaded) {
        setMessage("Wallet was created on the server, but the wallet list could not be reloaded. Retry Wallets refresh before continuing.");
        return;
      }
      let refreshWarning = "";
      try {
        await refreshActiveWallet(isCurrentOperation);
      } catch (error) {
        if (!isCurrentOperation()) return;
        refreshWarning = " Live balance refresh is unavailable: " + (error?.message || "retry refresh from the selected wallet.");
      }
      if (!isCurrentOperation()) return;
      setMessage("Wallet created. Add its public blockchain addresses to connect live data." + refreshWarning);
    } catch (error) {
      if (isCurrentOperation()) setMessage(created
        ? "Wallet was created, but a follow-up refresh failed: " + (error.message || "retry refresh from Wallets.")
        : (error.message || "Unable to create wallet."));
    } finally {
      if (isCurrentOperation()) setBusy(false);
    }
  };

  const switchWallet = async id => {
    if (!id) return;
    const switchGeneration = ++walletSwitchGeneration.current;
    const isCurrentSwitch = () => switchGeneration === walletSwitchGeneration.current;
    // Invalidate all in-flight address attach/verification/list work before the
    // selected wallet changes. Old async completions must not overwrite this view.
    walletLoadGeneration.current += 1;
    balanceRequestGeneration.current += 1;
    setAddressBalances({});
    setVerificationBusy("");
    setBusy(true); setMessage("");
    let refreshWarning = "";
    try {
      const { response, data } = await fetchWalletMutationWithTimeout(apiBaseUrl + "/api/v1/wallets/active", {
        method: "POST",
        headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ wallet_id: id }),
      }, "Wallet switch");
      if (!isCurrentSwitch()) return;
      if (!response.ok) throw new Error(data.detail || "Unable to switch wallet.");
      validateWalletActivationResponse(data, id);

      // Activation is the authoritative operation. A separate RPC refresh failure
      // must not leave the previous wallet selected in the client.
      try {
        const { response: refreshResponse, data: refreshData } = await fetchWalletMutationWithTimeout(apiBaseUrl + "/api/v1/wallet/refresh", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
        }, "Wallet switch balance refresh");
        if (!isCurrentSwitch()) return;
        if (!refreshResponse.ok) {
          refreshWarning = " Live balance refresh is unavailable: " + (refreshData.detail || "retry refresh from the selected wallet.");
        } else {
          onWalletUpdated?.({ wallet: refreshData.wallet, assets: refreshData.assets || [], updates: refreshData.updates || [] });
          onTransactionsUpdated?.(refreshData.transactions || []);
          const warnings = Array.isArray(refreshData.warnings) ? refreshData.warnings : [];
          if (warnings.length) refreshWarning = " Live refresh completed with warnings: " + warnings.join(" • ");
        }
      } catch (error) {
        if (!isCurrentSwitch()) return;
        refreshWarning = " Live balance refresh failed: " + (error?.message || "retry refresh from the selected wallet.");
      }

      // Always read the server's canonical active_wallet_id and the selected
      // wallet's saved addresses after a successful activation, even if RPC is down.
      if (!isCurrentSwitch()) return;
      const reloadResult = await loadWallets();
      if (!isCurrentSwitch()) return;
      if (!reloadResult?.loaded) {
        setMessage("The server accepted the wallet switch, but the active wallet list could not be reloaded. Retry the Wallets refresh before continuing.");
      } else if (!reloadResult.addressesLoaded) {
        setMessage("Wallet switched and the active profile is confirmed, but its saved addresses could not be loaded. Retry the address refresh." + refreshWarning);
      } else {
        setMessage("Wallet switched. The selected wallet is active." + refreshWarning);
      }
    } catch (error) {
      if (!isCurrentSwitch()) return;
      // A network error can happen after the server commits the activation.
      // Re-read the canonical active wallet before telling the user it failed.
      const recoveryResult = await loadWallets();
      if (!isCurrentSwitch()) return;
      if (!recoveryResult?.loaded) {
        setMessage("The wallet switch outcome could not be confirmed because the active wallet list is unavailable. Refresh Wallets before continuing.");
      } else if (String(recoveryResult.activeWalletId || "") === String(id)) {
        setMessage("The requested wallet is active on the server, although the switch response was interrupted. Live balances may need a separate refresh.");
      } else {
        setMessage(error.message || "Unable to switch wallet. The server's previously active wallet remains selected.");
      }
    } finally {
      if (isCurrentSwitch()) setBusy(false);
    }
  };

  const connectPhantom = async () => {
    setMessage("");
    const provider = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
    if (!provider || !provider.isPhantom) {
      setMessage("Phantom was not detected. Open World Wallet AI in a browser with the Phantom extension, or use the Phantom mobile in-app browser.");
      return;
    }
    if (!walletId) {
      setMessage("Select a wallet profile before connecting Phantom.");
      return;
    }
    setBusy(true);
    try {
      const result = await provider.connect();
      const publicAddress = String(result?.publicKey || provider.publicKey || "").trim();
      if (!publicAddress) throw new Error("Phantom connected without returning a public address.");
      if (!["solana", "solana-devnet"].includes(network)) setNetwork("solana");
      setAddress(publicAddress);
      setLabel("Phantom read-only");
      setShowAddressForm(true);
      setMessage("Phantom public address loaded for " + (["solana", "solana-devnet"].includes(network) ? network === "solana-devnet" ? "Solana Devnet" : "Solana Mainnet" : "Solana Mainnet") + ". Review the selected wallet profile, then choose Connect address to save it. No transaction was requested.");
    } catch (error) {
      if (error?.code === 4001) setMessage("Phantom connection was cancelled.");
      else setMessage(error?.message || "Unable to connect Phantom.");
    } finally {
      setBusy(false);
    }
  };

  const addAddress = async () => {
    const operationGeneration = walletLoadGeneration.current;
    const isCurrentOperation = () => operationGeneration === walletLoadGeneration.current;
    const value = address.trim();
    const cleanLabel = label.trim() || "primary";
    if (!value) return setMessage("Enter a public wallet address.");
    if (!selectedWalletId) return setMessage("Select a wallet first.");
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetchWalletListWithTimeout(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses",
        {
          method: "POST",
          headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
          body: JSON.stringify({ network, address: value, label: cleanLabel }),
        },
        "Wallet address attachment request"
      );
      if (!isCurrentOperation()) return;
      if (!response.ok) throw new Error(data.detail || "The server rejected this address. Check the network and public address, then try again.");

      // Confirm persistence from the server before telling the user the address is connected.
      const { response: listResponse, data: listData } = await fetchWalletListWithTimeout(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses",
        { headers: await walletAuthHeaders(accessToken) },
        "Saved address confirmation request"
      );
      if (!isCurrentOperation()) return;
      if (!listResponse.ok) {
        throw new Error("The server accepted the address, but verification failed. Refresh the Wallets page before submitting it again.");
      }
      const saved = (Array.isArray(listData.addresses) ? listData.addresses : []).some(item =>
        item.network === network &&
        (["ethereum", "sepolia", "bnb", "polygon"].includes(network)
          ? String(item.address || "").toLowerCase() === value.toLowerCase()
          : String(item.address || "") === value)
      );
      if (!saved) {
        throw new Error("The server accepted the request but the address was not found in the saved address list. Please retry.");
      }

      const savedAddress = (listData.addresses || []).find(item =>
        item.network === network &&
        (["ethereum", "sepolia", "bnb", "polygon"].includes(network)
          ? String(item.address || "").toLowerCase() === value.toLowerCase()
          : String(item.address || "") === value
        )
      );
      let ownershipVerified = Boolean(savedAddress?.ownership_verified);
      // Reuse the backend's persisted ownership proof. Do not prompt OKX to sign again
      // when this exact wallet address is already verified for this World Wallet account.
      if (!ownershipVerified && ["ethereum", "sepolia", "bnb", "polygon"].includes(network)) {
        const provider = externalProvider || window.ethereum || window.coinbaseWalletExtension;
        if (provider?.request) {
          try {
            const accounts = await provider.request({ method: "eth_accounts" });
            const chainHex = externalChainId ?? await provider.request({ method: "eth_chainId" });
            const expectedChain = { ethereum: 1, bnb: 56, polygon: 137, sepolia: 11155111 }[network];
            const connectedChain = typeof chainHex === "number" ? chainHex : Number.parseInt(String(chainHex), 16);
            const signerAccounts = Array.isArray(accounts) && accounts.length ? accounts : (externalAccount ? [externalAccount] : []);
            if (!isCurrentOperation()) return;
            if (signerAccounts.some(item => String(item).toLowerCase() === value.toLowerCase()) && connectedChain === expectedChain) {
              const challengeResponse = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses/challenge", {
                method: "POST",
                headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
                body: JSON.stringify({ network, address: value, label: cleanLabel }),
              });
              const challenge = await challengeResponse.json().catch(() => ({}));
              if (!isCurrentOperation()) return;
              if (!challengeResponse.ok) throw new Error(challenge.detail || "Could not create ownership challenge.");
              const messageHex = "0x" + Array.from(new TextEncoder().encode(challenge.message), byte => byte.toString(16).padStart(2, "0")).join("");
              const signature = await provider.request({ method: "personal_sign", params: [messageHex, value] });
              if (!isCurrentOperation()) return;
              const verifyResponse = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses/verify", {
                method: "POST",
                headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
                body: JSON.stringify({ challenge_id: challenge.challenge_id, signature }),
              });
              const verified = await verifyResponse.json().catch(() => ({}));
              if (!isCurrentOperation()) return;
              if (!verifyResponse.ok) throw new Error(verified.detail || "Address ownership verification failed.");
              ownershipVerified = verified.ownership_verified === true;
              const refreshedAddresses = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses", {
                headers: await walletAuthHeaders(accessToken),
              });
              const refreshedList = await refreshedAddresses.json().catch(() => ({}));
              if (!isCurrentOperation()) return;
              if (refreshedAddresses.ok) listData.addresses = refreshedList.addresses || listData.addresses;
            } else {
              setMessage("Address saved, but ownership is not verified. Connect the matching wallet on the selected network and retry to sign the verification message.");
            }
          } catch (signError) {
            if (!isCurrentOperation()) return;
            setMessage("Address saved but not ownership-verified: " + (signError?.message || "wallet signature was not completed."));
          }
        } else {
          setMessage("Address saved but not ownership-verified. Connect a compatible EVM wallet to sign the ownership challenge.");
        }
      }
      if (!isCurrentOperation()) return;
      setWalletAddresses(listData.addresses);
      setAddressesLoadedForWallet(walletId);
      setAddress("");
      if (ownershipVerified) setMessage("Address saved and ownership signature verified. No transaction was sent. Refreshing live wallet data…");
      else setMessage("Address saved; ownership is not verified by this action.");

      const addressStatusPrefix = ownershipVerified
        ? "Address saved and ownership verified."
        : "Address saved; ownership remains unverified.";

      // Address persistence is independent of chain refresh. A missing RPC or
      // unavailable indexer must not make a successfully saved address look unsaved.
      try {
        const refreshResponse = await fetch(apiBaseUrl + "/api/v1/wallet/refresh", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
        });
        const refreshData = await refreshResponse.json().catch(() => ({}));
        if (!isCurrentOperation()) return;
        if (!refreshResponse.ok) {
          setMessage(addressStatusPrefix + " Live data refresh is unavailable: " + (refreshData.detail || "use Refresh to retry."));
          return;
        }
        onWalletUpdated?.({ wallet: refreshData.wallet, assets: refreshData.assets || [], updates: refreshData.updates || [] });
        onTransactionsUpdated?.(refreshData.transactions || []);
        const warnings = Array.isArray(refreshData.warnings) ? refreshData.warnings : [];
        setMessage(warnings.length
          ? addressStatusPrefix + " Live refresh completed with warnings: " + warnings.join(" • ")
          : addressStatusPrefix + " Wallet refresh completed; confirm the displayed network and on-chain balance.");
      } catch (refreshError) {
        if (!isCurrentOperation()) return;
        setMessage(addressStatusPrefix + " Live data refresh failed: " + (refreshError?.message || "use Refresh to retry."));
      }
    } catch (error) {
      if (!isCurrentOperation()) return;
      setMessage(error.message || "Unable to connect address.");
    } finally {
      if (isCurrentOperation()) setBusy(false);
    }
  };

  const verifyAddressOwnership = async item => {
    if (!walletId || item.local || !["ethereum", "bnb", "polygon", "sepolia"].includes(item.network)) return;
    const operationGeneration = walletLoadGeneration.current;
    const isCurrentOperation = () => operationGeneration === walletLoadGeneration.current;
    const key = item.network + ":" + item.address;
    setVerificationBusy(key);
    setMessage("");
    try {
      const expectedChain = { ethereum: 1, bnb: 56, polygon: 137, sepolia: 11155111 }[item.network];
      const savedExternalConnection = getSavedExternalConnections().find(connection =>
        String(connection.walletId || "") === String(walletId) &&
        Number(connection.chainId) === expectedChain &&
        String(connection.address || "").toLowerCase() === String(item.address || "").toLowerCase()
      );
      const expectedProviderId = String(savedExternalConnection?.providerId || savedExternalConnection?.provider || "").toLowerCase();
      // Binance-linked addresses must be proved through Binance's own injected provider.
      // For OKX-linked addresses, WalletConnect is also valid when its approved account
      // exactly matches this saved address; the backend still verifies the personal_sign proof.
      const useWalletConnect = expectedProviderId !== "binance";
      const walletConnectProjectId = useWalletConnect
        ? String(import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || "").trim()
        : "";
      const initializeWalletConnectProvider = async () => {
        const { default: EthereumProvider } = await import("@walletconnect/ethereum-provider");
        const initialized = await EthereumProvider.init({
          projectId: walletConnectProjectId,
          // Ownership proof is scoped to the address being verified. Do not
          // require unrelated EVM networks to be approved by the wallet session.
          chains: [expectedChain],
          showQrModal: true,
          metadata: {
            name: "World Wallet AI",
            description: "Connect your self-custody wallet",
            url: window.location.origin,
            icons: [window.location.origin + "/favicon.ico"],
          },
        });
        walletConnectProviderRef.current = initialized;
        installWalletConnectListeners(initialized);
        return initialized;
      };
      if (useWalletConnect && !walletConnectProviderRef.current && walletConnectProjectId) {
        await initializeWalletConnectProvider();
        if (!isCurrentOperation()) return;
      }

      // Keep old saved public addresses untouched, but replace a stale WalletConnect
      // pairing if it did not approve the requested chain or personal_sign method.
      let walletConnectProvider = walletConnectProviderRef.current;
      if (useWalletConnect && walletConnectProvider?.session) {
        const namespace = walletConnectProvider.session.namespaces?.eip155;
        const approvedChains = Array.isArray(namespace?.chains) ? namespace.chains : [];
        const approvedAccounts = Array.isArray(namespace?.accounts) ? namespace.accounts : [];
        const expectedChainReference = "eip155:" + expectedChain;
        const expectedChainApproved = approvedChains.includes(expectedChainReference) ||
          approvedAccounts.some(account => String(account).startsWith(expectedChainReference + ":"));
        const approvedMethods = Array.isArray(namespace?.methods) ? namespace.methods : [];
        if (!expectedChainApproved || !approvedMethods.includes("personal_sign")) {
          try {
            await walletConnectProvider.disconnect();
          } catch {}
          if (!isCurrentOperation()) return;
          walletConnectProviderRef.current = null;
          walletConnectListenersRef.current = null;
          walletConnectProvider = walletConnectProjectId
            ? await initializeWalletConnectProvider()
            : null;
          if (!isCurrentOperation()) return;
        }
      }

      // If no usable saved session remains, open a fresh WalletConnect hand-off.
      // The owner must approve it in OKX; no signature or transaction is automatic.
      if (useWalletConnect && walletConnectProvider && !walletConnectProvider.session) {
        await withProviderTimeout(
          walletConnectProvider.connect(),
          180000,
          "WalletConnect ownership-verification connection"
        );
        if (!isCurrentOperation()) return;
      }
      const providerCandidates = (
        expectedProviderId === "binance"
          ? [window.binancew3w?.ethereum]
          : expectedProviderId === "okx"
            ? [window.okxwallet, externalProvider?.isOKXWallet || externalProvider?.isOkxWallet ? externalProvider : null, walletConnectProviderRef.current]
            : expectedProviderId === "walletconnect"
              ? [walletConnectProviderRef.current]
              : [
                  walletConnectProviderRef.current,
                  externalProvider,
                  window.binancew3w?.ethereum,
                  ...(Array.isArray(window.ethereum?.providers) ? window.ethereum.providers : []),
                  window.ethereum,
                  window.okxwallet,
                  window.coinbaseWalletExtension,
                ]
      ).filter((candidate, index, all) =>
        candidate && typeof candidate.request === "function" && all.indexOf(candidate) === index
      );
      // Match the exact saved address first, but do not stop at the first provider:
      // an injected provider may expose the same account on a different chain while
      // WalletConnect (or another installed wallet) already has the required chain.
      const matchingProviders = [];
      for (const candidate of providerCandidates) {
        try {
          const accounts = await candidate.request({ method: "eth_accounts" });
          if (!isCurrentOperation()) return;
          if (Array.isArray(accounts) && accounts.some(account =>
            String(account || "").toLowerCase() === String(item.address).toLowerCase()
          )) matchingProviders.push(candidate);
        } catch {}
      }
      if (!matchingProviders.length) {
        for (const candidate of providerCandidates) {
          try {
            const accounts = await candidate.request({ method: "eth_requestAccounts" });
            if (!isCurrentOperation()) return;
            if (Array.isArray(accounts) && accounts.some(account =>
              String(account || "").toLowerCase() === String(item.address).toLowerCase()
            )) matchingProviders.push(candidate);
          } catch (error) {
            if (isUserRejectedError(error)) throw error;
          }
        }
      }
      if (!matchingProviders.length) {
        const providerHint = expectedProviderId === "binance"
          ? "Open World Wallet AI inside Binance Wallet's DApp browser and connect the same Binance account."
          : expectedProviderId === "okx"
            ? "Connect the same OKX account through WalletConnect QR or OKX Wallet's DApp browser, and approve this exact address."
            : "Connect the wallet that owns this exact address.";
        throw new Error(providerHint + " No recovery phrase or private key is needed.");
      }

      const expectedChainHex = { ethereum: "0x1", bnb: "0x38", polygon: "0x89", sepolia: "0xaa36a7" }[item.network];
      const networkLabel = item.network === "ethereum" ? "Ethereum Mainnet"
        : item.network === "bnb" ? "BNB Chain Mainnet" : item.network === "polygon" ? "Polygon PoS Mainnet" : "Ethereum Sepolia";
      const readChainId = async candidate => {
        const value = await candidate.request({ method: "eth_chainId" });
        const valueText = String(value || "");
        return typeof value === "number" ? value
          : (/^0x/i.test(valueText) ? Number.parseInt(valueText, 16) : Number.parseInt(valueText, 10));
      };
      let provider = null;
      let observedChain = null;
      let switchError = null;

      // First inspect every matching provider. This avoids prompting a network
      // switch on a stale WalletConnect provider when another wallet is already
      // connected to the correct Ethereum Mainnet chain.
      for (const candidate of matchingProviders) {
        try {
          const chainId = await readChainId(candidate);
          if (!isCurrentOperation()) return;
          if (chainId === expectedChain) {
            provider = candidate;
            break;
          }
          observedChain = chainId;
        } catch (error) {
          switchError = error;
        }
      }

      // Only request a switch when none of the matching providers is already
      // on the required chain. The wallet must approve this standard EIP-3326 request.
      if (!provider) {
        for (const candidate of matchingProviders) {
          try {
            await candidate.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: expectedChainHex }],
            });
            if (!isCurrentOperation()) return;
            const switchedChain = await readChainId(candidate);
            if (!isCurrentOperation()) return;
            observedChain = switchedChain;
            if (switchedChain === expectedChain) {
              provider = candidate;
              break;
            }
          } catch (error) {
            if (isUserRejectedError(error)) throw error;
            switchError = error;
          }
        }
      }

      if (!provider) {
        const chainDescription = observedChain === null ? "unavailable"
          : "0x" + observedChain.toString(16);
        throw new Error(
          "The connected wallet did not confirm " + networkLabel +
          " (reported chain " + chainDescription + "). Approve the network switch in your wallet, then retry." +
          (switchError?.message ? " Wallet response: " + switchError.message : "")
        );
      }

      const challengeResponse = await fetch(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses/challenge",
        {
          method: "POST",
          headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
          body: JSON.stringify({ network: item.network, address: item.address, label: item.label || "primary" }),
        }
      );
      const challenge = await challengeResponse.json().catch(() => ({}));
      if (!isCurrentOperation()) return;
      if (!challengeResponse.ok) throw new Error(challenge.detail || "Could not create an ownership challenge.");

      const messageHex = "0x" + Array.from(
        new TextEncoder().encode(challenge.message),
        byte => byte.toString(16).padStart(2, "0")
      ).join("");
      const signature = await provider.request({
        method: "personal_sign",
        params: [messageHex, item.address],
      });
      if (!isCurrentOperation()) return;
      const verifyResponse = await fetch(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses/verify",
        {
          method: "POST",
          headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
          body: JSON.stringify({ challenge_id: challenge.challenge_id, signature }),
        }
      );
      const verified = await verifyResponse.json().catch(() => ({}));
      if (!isCurrentOperation()) return;
      if (!verifyResponse.ok || verified.ownership_verified !== true) {
        throw new Error(verified.detail || "The wallet signature did not verify this address.");
      }

      const addressResponse = await fetch(
        apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses",
        { headers: await walletAuthHeaders(accessToken) }
      );
      const addressData = await addressResponse.json().catch(() => ({}));
      if (!isCurrentOperation()) return;
      if (!addressResponse.ok) throw new Error(addressData.detail || "Ownership was verified, but the address list could not be refreshed.");
      const refreshedAddresses = addressData.addresses || [];
      setWalletAddresses(refreshedAddresses);
      setAddressesLoadedForWallet(walletId);

      let refreshWarning = "";
      try {
        const refreshResponse = await fetch(apiBaseUrl + "/api/v1/wallet/refresh", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
        });
        const refreshData = await refreshResponse.json().catch(() => ({}));
        if (!isCurrentOperation()) return;
        if (refreshResponse.ok) {
          onWalletUpdated?.({ wallet: refreshData.wallet, assets: refreshData.assets || [], updates: refreshData.updates || [] });
          onTransactionsUpdated?.(refreshData.transactions || []);
          if (Array.isArray(refreshData.warnings) && refreshData.warnings.length) {
            refreshWarning = " Live refresh warning: " + refreshData.warnings.join(" • ");
          }
        } else {
          refreshWarning = " The address is verified, but live wallet refresh is unavailable: " + (refreshData.detail || "retry refresh.");
        }
      } catch (refreshError) {
        refreshWarning = " The address is verified, but live wallet refresh failed: " + (refreshError?.message || "retry refresh.");
      }

      if (!isCurrentOperation()) return;
      await checkAddressBalance({ ...item, ownership_verified: true });
      if (!isCurrentOperation()) return;
      setMessage("Wallet ownership verified by message signature. No funds were moved." + refreshWarning);
    } catch (error) {
      if (!isCurrentOperation()) return;
      setMessage("Ownership verification was not completed: " + (error?.message || "wallet signature failed."));
    } finally {
      if (isCurrentOperation()) setVerificationBusy("");
    }
  };

  const checkAddressBalance = async item => {
    if (!walletId || item.local) return;
    const requestGeneration = balanceRequestGeneration.current;
    const requestedWalletId = walletId;
    const key = item.network + ":" + item.address;
    setAddressBalances(previous => ({ ...previous, [key]: { ...(previous[key] || {}), loading: true, error: "" } }));
    try {
      const query = new URLSearchParams({ network: item.network, address: item.address });
      const { response, data } = await fetchWalletAddressBalanceWithTimeout(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(requestedWalletId) + "/addresses/balance?" + query.toString(), {
        headers: await walletAuthHeaders(accessToken),
      });
      if (!response.ok) throw new Error(data.detail || "Unable to check this address balance.");
      const validated = validateWalletAddressBalanceResponse(data, {
        walletId: requestedWalletId,
        network: item.network,
        address: item.address,
        ownershipVerified: item.ownership_verified === true,
      });
      if (requestGeneration !== balanceRequestGeneration.current) return;
      setAddressBalances(previous => ({ ...previous, [key]: { loading: false, balance: validated.balance, asset: validated.asset, syncedAt: validated.syncedAt, ownershipVerified: validated.ownershipVerified, spendEligible: validated.spendEligible, error: "" } }));
    } catch (error) {
      if (requestGeneration !== balanceRequestGeneration.current) return;
      setAddressBalances(previous => ({ ...previous, [key]: { ...(previous[key] || {}), loading: false, error: error.message || "Balance check failed." } }));
    }
  };

  const discoverWallets = async () => {
    setDiscoveringWallets(true);
    setMessage("");
    setDiscoveredWallets([]);
    try {
      const providers = await discoverEip6963Providers(window);
      setDiscoveredWallets(providers);
      if (!providers.length) setMessage("No injected EVM wallets were detected. Open a supported wallet's DApp browser or install its browser extension, then retry.");
      else setMessage("Found " + providers.length + " wallet provider(s). Select one below to connect; discovery did not request account access.");
    } catch (error) {
      setMessage(error?.message || "Wallet discovery failed. You can retry or use the provider-specific buttons.");
    } finally { setDiscoveringWallets(false); }
  };

  const connectDiscoveredWallet = async entry => {
    if (!walletId) { setMessage("Select an active World Wallet profile first."); return; }
    if (!entry?.provider || typeof entry.provider.request !== "function") return;
    setBusy(true); setMessage("");
    try {
      const accounts = await withProviderTimeout(entry.provider.request({ method: "eth_requestAccounts" }), 60000, entry.name + " account request");
      const selectedAddress = Array.isArray(accounts) ? accounts.find(value => /^0x[a-fA-F0-9]{40}$/.test(String(value || ""))) : "";
      if (!selectedAddress) throw new Error(entry.name + " did not return an EVM account.");
      const chainValue = await withProviderTimeout(entry.provider.request({ method: "eth_chainId" }), 15000, entry.name + " network request");
      const chainId = typeof chainValue === "number" ? chainValue : (/^0x/i.test(String(chainValue)) ? Number.parseInt(String(chainValue), 16) : Number.parseInt(String(chainValue), 10));
      const networkName = networkForEvmChain(chainId);
      if (!networkName) throw new Error("Unsupported network (" + String(chainValue) + "). Switch to Ethereum Mainnet, BNB Chain Mainnet, Polygon PoS Mainnet, or Ethereum Sepolia, then reconnect.");
      const providerId = (entry.rdns || entry.name || "injected").toLowerCase().replace(/[^a-z0-9.-]/g, "-");
      const networkLabel = { ethereum: "Ethereum Mainnet", bnb: "BNB Chain Mainnet", polygon: "Polygon PoS Mainnet", sepolia: "Ethereum Sepolia" }[networkName];
      const record = { provider: entry.name, providerId, namespace: "eip155", chainId, network: networkName, address: selectedAddress, label: entry.name + " · " + networkLabel, connectedAt: new Date().toISOString(), walletId };
      const saved = getSavedExternalConnections();
      const next = [...saved.filter(item => !(String(item.walletId || "") === String(walletId) && String(item.providerId || item.provider || "").toLowerCase() === providerId && Number(item.chainId) === chainId && String(item.address || "").toLowerCase() === selectedAddress.toLowerCase())), record];
      localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: record }));
      await loadAddresses(walletId);
      setMessage(entry.name + " connected. Its public address was saved for " + networkLabel + ". Ownership is not yet verified; use Verify ownership. No transaction was sent.");
      setDiscoveredWallets([]);
    } catch (error) {
      setMessage(error?.message || entry.name + " connection failed.");
    } finally { setBusy(false); }
  };

  const connectPhantomWallet = async () => {
    if (!walletId) { setMessage("Select an active World Wallet profile first."); return; }
    const provider = window.phantom?.solana ||
      (window.solana?.isPhantom ? window.solana : null);
    if (!provider || typeof provider.connect !== "function") {
      setMessage("Phantom was not detected. Open World Wallet AI in the Phantom browser and try again.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const result = await withProviderTimeout(provider.connect(), 60000, "Phantom account request");
      const selectedAddress = provider.publicKey?.toBase58?.() ||
        result?.publicKey?.toBase58?.() || "";
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(selectedAddress)) {
        throw new Error("Phantom did not return a valid Solana public address.");
      }
      const record = {
        provider: "Phantom",
        providerId: "phantom",
        namespace: "solana",
        network: "solana_mainnet",
        address: selectedAddress,
        label: "Phantom Wallet · Solana Mainnet",
        connectedAt: new Date().toISOString(),
        walletId
      };
      const saved = getSavedExternalConnections();
      const next = [
        ...saved.filter(item => !(
          String(item.walletId || "") === String(walletId) &&
          String(item.providerId || item.provider || "").toLowerCase() === "phantom" &&
          item.namespace === "solana" &&
          item.network === "solana_mainnet" &&
          String(item.address || "") === selectedAddress
        )),
        record
      ];
      localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: record }));
      await loadAddresses(walletId);
      setMessage("Phantom connected. Solana Mainnet public address saved. Ownership is not verified; use Verify Solana Mainnet with Phantom in Wallet Vault. No transaction was sent.");
      setShowWalletPicker(false);
    } catch (error) {
      setMessage(error?.message || "Phantom connection failed.");
    } finally { setBusy(false); }
  };

  const connectOkxWallet = async () => {
    if (!walletId) { setMessage("Select an active World Wallet profile first."); return; }
    setBusy(true); setMessage("");
    try {
      // OKX injects its EVM provider in the OKX Wallet dApp browser.
      // Do not silently treat another wallet provider as OKX.
      const provider = window.okxwallet && typeof window.okxwallet.request === "function"
        ? window.okxwallet
        : (externalProvider && (externalProvider.isOKXWallet || externalProvider.isOkxWallet) ? externalProvider : null);
      if (!provider) {
        throw new Error("OKX Wallet was not detected. Open World Wallet AI inside OKX Wallet's DApp browser, then retry.");
      }
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const selectedAddress = Array.isArray(accounts) ? accounts.find(value => /^0x[a-fA-F0-9]{40}$/.test(String(value || ""))) : "";
      if (!selectedAddress) throw new Error("OKX did not return an EVM account.");
      const chainValue = await provider.request({ method: "eth_chainId" });
      const chainText = String(chainValue || "");
      const chainId = typeof chainValue === "number" ? chainValue
        : (/^0x/i.test(chainText) ? Number.parseInt(chainText, 16) : Number.parseInt(chainText, 10));
      const networkByChain = { 1: "ethereum", 56: "bnb", 137: "polygon", 11155111: "sepolia" };
      const networkName = networkByChain[chainId];
      if (!networkName) throw new Error("Unsupported network. Switch OKX to Ethereum Mainnet, BNB Chain Mainnet, Polygon PoS Mainnet, or Ethereum Sepolia.");
      const saved = getSavedExternalConnections();
      const record = {
        provider: "okx",
        providerId: "okx",
        namespace: "eip155",
        chainId,
        network: networkName,
        address: selectedAddress,
        label: "OKX Wallet · " + ({ ethereum: "Ethereum Mainnet", bnb: "BNB Chain Mainnet", polygon: "Polygon PoS Mainnet", sepolia: "Ethereum Sepolia" }[networkName]),
        connectedAt: new Date().toISOString(),
        walletId,
      };
      const next = [...saved.filter(item => !(
        String(item.walletId || "") === String(walletId) &&
        String(item.providerId || item.provider || "").toLowerCase() === "okx" &&
        Number(item.chainId) === chainId &&
        String(item.address || "").toLowerCase() === selectedAddress.toLowerCase()
      )), record];
      localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: record }));
      await loadAddresses(walletId);
      setMessage("OKX account connected and its public address saved for " + record.label.split(" · ")[1] + ". Ownership is not yet verified; use Verify ownership before spending. No transaction was sent.");
    } catch (error) {
      setMessage(error?.message || "OKX Wallet connection failed.");
    } finally { setBusy(false); }
  };

  const connectBinanceWallet = async () => {
    if (!walletId) { setMessage("Select an active World Wallet profile first."); return; }
    setBusy(true); setMessage("");
    try {
      // Use only Binance's injected provider; never silently fall back to another wallet.
      const provider = window.binancew3w?.ethereum;
      if (!provider || typeof provider.request !== "function") {
        throw new Error("Binance Web3 Wallet was not detected. Open World Wallet AI inside Binance Wallet's DApp browser, then retry.");
      }
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const selectedAddress = Array.isArray(accounts) ? accounts.find(value => /^0x[a-fA-F0-9]{40}$/.test(String(value || ""))) : "";
      if (!selectedAddress) throw new Error("Binance Wallet did not return an EVM account.");
      const chainValue = await provider.request({ method: "eth_chainId" });
      const chainText = String(chainValue || "");
      const chainId = typeof chainValue === "number" ? chainValue : (/^0x/i.test(chainText) ? Number.parseInt(chainText, 16) : Number.parseInt(chainText, 10));
      const networkByChain = { 1: "ethereum", 56: "bnb", 137: "polygon", 11155111: "sepolia" };
      const networkName = networkByChain[chainId];
      if (!networkName) throw new Error("Unsupported Binance Wallet network. Switch to Ethereum Mainnet, BNB Chain Mainnet, Polygon PoS Mainnet, or Ethereum Sepolia.");
      const saved = getSavedExternalConnections();
      const record = { provider: "binance", providerId: "binance", namespace: "eip155", chainId, network: networkName, address: selectedAddress, label: "Binance Wallet · " + ({ ethereum: "Ethereum Mainnet", bnb: "BNB Chain Mainnet", polygon: "Polygon PoS Mainnet", sepolia: "Ethereum Sepolia" }[networkName]), connectedAt: new Date().toISOString(), walletId };
      const next = [...saved.filter(item => !(String(item.walletId || "") === String(walletId) && String(item.providerId || item.provider || "").toLowerCase() === "binance" && Number(item.chainId) === chainId && String(item.address || "").toLowerCase() === selectedAddress.toLowerCase())), record];
      localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: record }));
      await loadAddresses(walletId);
      setMessage("Binance Wallet account connected and its public address saved for " + record.label.split(" · ")[1] + ". Ownership is not yet verified; use Verify ownership before spending. No transaction was sent.");
    } catch (error) { setMessage(error?.message || "Binance Wallet connection failed."); }
    finally { setBusy(false); }
  };

  const persistWalletConnectAddresses = async (provider, targetWalletId, announce = true) => {
    if (!targetWalletId) return [];
    const [activeAccounts, activeChainId] = await Promise.all([
      withProviderTimeout(provider.request({ method: "eth_accounts" }), 15000, "WalletConnect account refresh"),
      withProviderTimeout(provider.request({ method: "eth_chainId" }), 15000, "WalletConnect network refresh"),
    ]);
    const approvedAccounts = collectWalletConnectAccounts(provider.session, activeChainId, activeAccounts);
    if (!approvedAccounts.length) {
      throw new Error("WalletConnect is active but returned no supported Ethereum, BNB Chain, or Sepolia address.");
    }
    const connectedAt = new Date().toISOString();
    const records = approvedAccounts.map(account => ({
      provider: "walletconnect",
      providerId: "walletconnect",
      namespace: "eip155",
      chainId: account.chainId,
      network: account.network,
      address: account.address,
      label: "WalletConnect · " + ({ ethereum: "Ethereum Mainnet", bnb: "BNB Chain Mainnet", sepolia: "Ethereum Sepolia" }[account.network]),
      connectedAt,
      walletId: targetWalletId,
    }));
    const next = mergeWalletConnectConnections(getSavedExternalConnections(), records);
    localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
    for (const record of records) {
      window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: record }));
    }
    await loadAddresses(targetWalletId);
    if (announce) {
      setMessage("WalletConnect connected. Saved " + records.length + " approved public address record(s) for this wallet across supported EVM networks. Ownership remains unverified until you select Verify ownership. No transaction was sent.");
    }
    return records;
  };

  const installWalletConnectListeners = provider => {
    if (!provider || walletConnectListenersRef.current === provider) return;
    walletConnectListenersRef.current = provider;
    const refresh = async () => {
      const targetWalletId = walletConnectSessionWalletIdRef.current;
      if (!targetWalletId || !provider.session) return;
      try {
        await persistWalletConnectAddresses(provider, targetWalletId, false);
        setMessage("WalletConnect session updated. Approved public addresses were retained by network; ownership verification is still required.");
      } catch (error) {
        setMessage(error?.message || "WalletConnect session changed, but address refresh did not complete.");
      }
    };
    provider.on("accountsChanged", refresh);
    provider.on("chainChanged", refresh);
    provider.on("session_event", refresh);
    provider.on("session_update", refresh);
    provider.on("disconnect", () => {
      // Session disconnect never deletes previously saved or attached public addresses.
      walletConnectProviderRef.current = null;
      walletConnectListenersRef.current = null;
      walletConnectSessionWalletIdRef.current = "";
      setMessage("WalletConnect session disconnected. Previously saved public addresses remain attached; reconnect to refresh the session.");
    });
  };

  const connectWalletConnect = async () => {
    if (!walletId) { setMessage("Select an active World Wallet profile first."); return; }
    const projectId = String(import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || "").trim();
    if (!projectId) {
      setMessage("WalletConnect is not configured on this frontend yet. Set VITE_WALLETCONNECT_PROJECT_ID in the frontend build environment, then rebuild and deploy.");
      return;
    }
    setBusy(true);
    setMessage("");
    walletConnectSessionWalletIdRef.current = walletId;
    try {
      let provider = walletConnectProviderRef.current;
      if (!provider) {
        const { default: EthereumProvider } = await import("@walletconnect/ethereum-provider");
        provider = await EthereumProvider.init({
          projectId,
          // Request all supported EVM networks as required session chains.
          // Ethereum Mainnet must not be left as an optional or silently omitted chain.
          chains: [1, 56, 137, 11155111],
          showQrModal: true,
          metadata: {
            name: "World Wallet AI",
            description: "Connect your self-custody wallet",
            url: window.location.origin,
            icons: [window.location.origin + "/favicon.ico"],
          },
        });
        walletConnectProviderRef.current = provider;
      }
      installWalletConnectListeners(provider);
      // A restored session is usable only if OKX approved every supported EVM
      // network and the personal_sign method required for ownership challenges.
      const sessionSupportsAllNetworks = session => {
        const namespace = session?.namespaces?.eip155;
        const approvedChains = Array.isArray(namespace?.chains) ? namespace.chains : [];
        const approvedAccounts = Array.isArray(namespace?.accounts) ? namespace.accounts : [];
        const missingChains = [1, 56, 137, 11155111].filter(chainId => {
          const chainReference = "eip155:" + chainId;
          return !approvedChains.includes(chainReference) &&
            !approvedAccounts.some(account => String(account).startsWith(chainReference + ":"));
        });
        const methods = Array.isArray(namespace?.methods) ? namespace.methods : [];
        return missingChains.length === 0 && methods.includes("personal_sign");
      };
      if (provider.session && !sessionSupportsAllNetworks(provider.session)) {
        try { await provider.disconnect(); } catch {}
        walletConnectProviderRef.current = null;
        walletConnectListenersRef.current = null;
        const { default: EthereumProvider } = await import("@walletconnect/ethereum-provider");
        provider = await EthereumProvider.init({
          projectId,
          chains: [1, 56, 137, 11155111],
          showQrModal: true,
          metadata: {
            name: "World Wallet AI",
            description: "Connect your self-custody wallet",
            url: window.location.origin,
            icons: [window.location.origin + "/favicon.ico"],
          },
        });
        walletConnectProviderRef.current = provider;
        installWalletConnectListeners(provider);
      }
      if (!provider.session) {
        await withProviderTimeout(provider.connect(), 180000, "WalletConnect connection");
      }
      if (!sessionSupportsAllNetworks(provider.session)) {
        throw new Error("OKX connected without approving all required networks (Ethereum Mainnet, BNB Chain Mainnet, Polygon PoS Mainnet and Sepolia). Reconnect and approve all four network permissions in OKX.");
      }
      await persistWalletConnectAddresses(provider, walletId, true);
    } catch (error) {
      setMessage(error?.message || "WalletConnect connection failed. Approve the QR/deep-link request in your wallet, then retry.");
    } finally {
      setBusy(false);
    }
  };

  const selectedWallet = wallets.find(w => w.id === walletId);
  const allAccountLocalEntries = localEntries.filter(entry => {
    const serverWalletId = entry.serverWalletId || (String(entry.walletId || "").startsWith("wallet_") ? entry.walletId : "");
    const belongsToAccount = entry.ownerUserId
      ? String(entry.ownerUserId) === String(accountUserId)
      : Boolean(serverWalletId && wallets.some(item => item.id === serverWalletId));
    return belongsToAccount;
  });
  const accountLocalEntries = allAccountLocalEntries.filter(entry => {
    const serverWalletId = entry.serverWalletId || (String(entry.walletId || "").startsWith("wallet_") ? entry.walletId : "");
    return String(serverWalletId) === String(walletId);
  });
  const localWalletAddresses = accountLocalEntries.flatMap(entry => {
    const addressSet = entry.addresses && typeof entry.addresses === "object"
      ? entry.addresses
      : { [entry.network || "ethereum"]: entry.address };
    return Object.entries(addressSet).filter(([, value]) => typeof value === "string" && value.length).map(([addressNetwork, value]) => ({
      network: addressNetwork,
      address: value,
      label: (entry.name || "Local signing wallet") + (entry.walletNumber ? " · ID " + entry.walletNumber : ""),
      local: true,
      walletId: entry.walletId,
      walletNumber: entry.walletNumber || "",
      generated: true,
    }));
  });
  const visibleAddresses = [...walletAddresses, ...localWalletAddresses].filter((item, index, all) => all.findIndex(other => other.network === item.network && other.address?.toLowerCase() === item.address?.toLowerCase()) === index);
  const walletNumberFor = id => allAccountLocalEntries.find(entry => (entry.serverWalletId || entry.walletId) === id)?.walletNumber || String(wallets.find(item => item.id === id)?.wallet_number || "Create a signing wallet");
  const activeLocalEntry = accountLocalEntries.find(entry => (entry.serverWalletId || entry.walletId) === walletId);
  const activeLocalAddressSet = activeLocalEntry?.addresses && typeof activeLocalEntry.addresses === "object"
    ? activeLocalEntry.addresses
    : (activeLocalEntry?.address ? { [activeLocalEntry.network || "ethereum"]: activeLocalEntry.address } : {});
  const localAddressSyncKey = Object.entries(activeLocalAddressSet).map(([networkName, value]) => networkName + ":" + value).sort().join("|");
  const serverAddressSyncKey = walletAddresses.map(item => String(item.network || "") + ":" + String(item.address || "").toLowerCase()).sort().join("|");

  // Read every attached public address when the selected wallet is loaded so
  // ETH and BNB balances (and any additional address on those chains) appear
  // together without requiring a separate manual balance check.
  useEffect(() => {
    if (!walletId || addressesLoadedForWallet !== walletId || !accessToken) return undefined;
    const generation = balanceRequestGeneration.current;
    for (const item of visibleAddresses) {
      if (!item.local) void checkAddressBalance(item);
    }
    return () => {
      if (balanceRequestGeneration.current === generation) balanceRequestGeneration.current += 1;
    };
  }, [walletId, addressesLoadedForWallet, accessToken, serverAddressSyncKey]);

  useEffect(() => {
    if (!walletId || addressesLoadedForWallet !== walletId || !accessToken || !activeLocalEntry || !localAddressSyncKey) return;
    let cancelled = false;
    (async () => {
      const known = new Set(walletAddresses.map(item => String(item.network || "") + ":" + String(item.address || "").toLowerCase()));
      const failures = [];
      for (const [networkName, addressValue] of Object.entries(activeLocalAddressSet)) {
        const key = networkName + ":" + String(addressValue).toLowerCase();
        if (known.has(key)) continue;
        try {
          const response = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(walletId) + "/addresses", {
            method: "POST",
            headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
            body: JSON.stringify({ network: networkName, address: addressValue, label: "generated " + (activeLocalEntry.walletNumber || "wallet") }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.detail || "Address sync failed.");
          known.add(key);
        } catch (error) {
          failures.push(networkName + ": " + (error?.message || "sync failed"));
        }
        if (cancelled) return;
      }
      if (cancelled) return;
      await loadAddresses(walletId);
      if (failures.length) setMessage("Some generated receiving addresses still need sync: " + failures.join("; "));
      else setMessage("The selected wallet's generated addresses are synced.");
    })().catch(error => {
      if (!cancelled) setMessage(error?.message || "Unable to sync generated wallet addresses.");
    });
    return () => { cancelled = true; };
  }, [walletId, addressesLoadedForWallet, accessToken, apiBaseUrl, accountUserId, localAddressSyncKey, serverAddressSyncKey]);


  return <section className="content feature-content">
    <div className="page-heading">
      <div><p className="eyebrow">WALLET MANAGEMENT</p><h1>Wallets</h1><p className="muted">Generate full self-custody wallets, manage their receiving addresses, and switch the active wallet.</p></div>
      <button className="secondary" onClick={loadWallets} disabled={busy}>{busy ? "Working…" : "↻ Refresh"}</button>
    </div>
    {message && <div className={/unable|invalid|failed|enter|select/i.test(message) ? "feature-error" : "feature-success"}>{message}</div>}
    <article className="panel action-panel balmz-wallet-visibility" aria-labelledby="balmz-wallet-heading">
      <p className="feature-kicker">WORLD WALLET ASSET</p>
      <div className="panel-head">
        <div><h2 id="balmz-wallet-heading">BALMZ in this wallet</h2><span>Visible across supported networks; balances appear only after on-chain verification.</span></div>
        <strong>31B planned global allocation</strong>
      </div>
      <div className="tool-list">
        <div className="tool-row"><div><b>BALMZ · Ethereum Mainnet</b><small>ERC-20 · 18 decimals planned</small><small>Contract address and wallet balance require production verification.</small></div><strong>Visible · verification pending</strong><button type="button" className="secondary" onClick={() => onSelectAsset?.("BALMZ")}>View asset</button></div>
        <div className="tool-row"><div><b>BALMZ-BNB · BNB Chain Mainnet</b><small>ERC-20 · 18 decimals planned</small><small>Mainnet contract address and wallet balance not yet verified.</small></div><strong>Visible · deployment pending</strong><button type="button" className="secondary" onClick={() => onSelectAsset?.("BALMZ-BNB")}>View asset</button></div>
        <div className="tool-row"><div><b>BALMZ-SOL · Solana Mainnet</b><small>SPL · 9 decimals planned</small><small>Mainnet mint address and wallet balance not yet verified.</small></div><strong>Visible · mint pending</strong><button type="button" className="secondary" onClick={() => onSelectAsset?.("BALMZ-SOL")}>View asset</button></div>
      </div>
      <div className="security-note">Testnet assets are separate: BALMZ-SEP (Sepolia) and BALMZ-SOL-DEVNET (Solana Devnet). They are never counted as Mainnet holdings. No token balance, price, or contract address is invented here.</div>
    </article>
    <WalletVault key={accountUserId || "anonymous"} accessToken={accessToken} apiBaseUrl={apiBaseUrl} userId={accountUserId} allowedServerWalletIds={wallets.map(item => item.id)} serverWalletNumberById={Object.fromEntries(wallets.map(item => [item.id, item.wallet_number || ""]))} activeWalletId={walletId} onWalletSelected={switchWallet} onWalletCreated={async () => {
      const operationGeneration = walletSwitchGeneration.current;
      const isCurrentOperation = () => operationGeneration === walletSwitchGeneration.current;
      const reloadResult = await loadWallets();
      if (!isCurrentOperation()) return;
      if (!reloadResult?.loaded) {
        setMessage("Wallet data was saved, but the account wallet list could not be reloaded. Retry Wallets refresh.");
        return;
      }
      try {
        await refreshActiveWallet(isCurrentOperation);
      } catch (error) {
        if (isCurrentOperation()) setMessage("Wallet data was saved. Live balance refresh is unavailable: " + (error?.message || "retry refresh from Wallets."));
      }
    }} />
    <div className="feature-grid">
      <article className="panel action-panel">
        <p className="feature-kicker">WALLET STRUCTURE</p>
        <h2>Independent self-custody wallets</h2>
        <p className="muted">Use Generate complete wallet above. Each wallet has its own recovery phrase, encrypted key material, 11-digit wallet ID, public addresses, and separate account history.</p>
        <div className="security-note">Ethereum and BNB Chain use the same EVM mainnet address within one wallet. Bitcoin and Solana have their own mainnet addresses. Sepolia and Solana Devnet use separate test-network derivations.</div>
      </article>
      <article className="panel action-panel">
        <p className="feature-kicker">ACTIVE WALLET</p>
        <h2>{selectedWallet?.name || "No wallet selected"}</h2>
        <div className="security-note">Wallet ID: <strong>{walletId ? walletNumberFor(walletId) : "No wallet selected"}</strong></div>
        <div className="address-row-actions" style={{ margin: "12px 0" }}>
          <button type="button" className="primary" disabled={busy || !walletId} onClick={() => { setShowWalletPicker(true); void discoverWallets(); }}>{discoveringWallets ? "Finding wallets…" : "Connect Wallet"}</button>
          <button type="button" className="primary" disabled={busy || !walletId} onClick={connectBinanceWallet}>Connect Binance Wallet</button>
          <button type="button" className="secondary" disabled={busy || !walletId} onClick={connectOkxWallet}>Connect OKX Wallet</button>
          <button type="button" className="secondary" disabled={busy || !walletId} onClick={connectWalletConnect}>{busy ? "Connecting…" : "Connect WalletConnect (QR)"}</button>
          <span className="security-note">Use WalletConnect QR or your wallet's supported mobile hand-off. Approved Ethereum, BNB Chain and Sepolia addresses are retained separately for this World Wallet profile. Connection only reads public addresses; ownership verification is a separate step.</span>
          <span className="security-note">WalletConnect requires the frontend build variable VITE_WALLETCONNECT_PROJECT_ID. Missing configuration is reported here; no private key or recovery phrase is requested.</span>
          {showWalletPicker && <div className="wallet-provider-list" role="group" aria-label="Choose a wallet" style={{ display: "grid", gap: 10, padding: 12, marginTop: 10, border: "1px solid var(--border, #444)", borderRadius: 12 }}>
            <strong>Choose a wallet</strong>
            <div className="security-note">Select a wallet provider. If it is not detected, open this website in that wallet’s DApp browser and try again. No transaction or signature is requested until you choose a provider.</div>
            <button type="button" className="secondary" disabled={busy} onClick={connectPhantomWallet}>Phantom Wallet <span className="security-note">· {window.phantom?.solana?.connect || window.solana?.isPhantom ? "Detected" : "Not detected in this browser"}</span></button>
            <button type="button" className="secondary" disabled={busy} onClick={connectBinanceWallet}>Binance Wallet <span className="security-note">· {window.binancew3w?.ethereum?.request ? "Detected" : "Not detected in this browser"}</span></button>
            <button type="button" className="secondary" disabled={busy} onClick={connectOkxWallet}>OKX Wallet <span className="security-note">· {window.okxwallet?.request || externalProvider?.isOKXWallet || externalProvider?.isOkxWallet ? "Detected" : "Not detected in this browser"}</span></button>
            {discoveredWallets.map((entry, index) => <button type="button" className="secondary" key={entry.uuid || entry.rdns || entry.name + index} disabled={busy} onClick={() => connectDiscoveredWallet(entry)}>
              {entry.icon && <img src={entry.icon} alt="" width="20" height="20" style={{ verticalAlign: "middle", marginRight: 8 }} />}
              {entry.name}
            </button>)}
            {!discoveringWallets && discoveredWallets.length === 0 && <span className="security-note">No additional injected wallets were detected. Binance and OKX remain listed above so you can retry from their DApp browsers.</span>}
            {discoveringWallets && <span className="security-note">Searching this browser for injected wallets…</span>}
            <button type="button" className="secondary" disabled={discoveringWallets || busy} onClick={() => void discoverWallets()}>Scan again</button>
            <button type="button" className="secondary" onClick={() => setShowWalletPicker(false)}>Close</button>
          </div>}
        </div>
        <select value={walletId} onChange={e => switchWallet(e.target.value)} disabled={busy || !wallets.length}>
          {wallets.length ? wallets.map(w => <option key={w.id} value={w.id}>{w.name} · ID {walletNumberFor(w.id)}{w.active ? " • Active" : ""}</option>) : <option value="">No wallets</option>}
        </select>
        <div className="tool-list">
          {visibleAddresses.length ? visibleAddresses.map(a => {
            const key = a.network + ":" + a.address;
            const balance = addressBalances[key];
            const networkLabel = ({ ethereum: "Ethereum Mainnet", sepolia: "Ethereum Sepolia (testnet)", bnb: "BNB Chain", polygon: "Polygon PoS Mainnet", bitcoin: "Bitcoin", solana_mainnet: "Solana Mainnet", solana_devnet: "Solana Devnet (testnet)" })[a.network] || a.network.toUpperCase();
            return <div className="tool-row" key={key}>
              <div>
                <b>{networkLabel}</b>
                <small>{a.label}{a.local ? " • Local vault" : ""}{["ethereum", "sepolia", "bnb", "polygon"].includes(a.network) ? (a.ownership_verified ? " • Ownership verified" : " • Not ownership-verified") : ""}</small>
                {balance?.balance !== undefined && <small>
                  {Number(balance.balance).toLocaleString("en-US", { maximumFractionDigits: 8 })} {balance.asset}
                  {a.network === "polygon"
                    ? (a.ownership_verified ? " · verified read-only balance; Polygon transfers disabled" : " · public read-only preview; ownership proof required")
                    : (a.ownership_verified ? " · verified wallet balance" : " · public read-only preview; verify to spend")}
                </small>}
                {balance?.error && <small className="feature-error">{balance.error}</small>}
              </div>
              <code>{a.address}</code>
              <div className="address-row-actions">
                <button className="secondary" onClick={() => navigator.clipboard?.writeText(a.address)}>Copy</button>
                {!a.local && ["ethereum", "sepolia", "bnb", "polygon"].includes(a.network) && !a.ownership_verified && <button className="secondary" disabled={Boolean(verificationBusy) || busy} onClick={() => verifyAddressOwnership(a)}>{verificationBusy === key ? "Sign in wallet…" : "Verify ownership"}</button>}
                {!a.local && <button className="secondary" disabled={Boolean(balance?.loading)} onClick={() => checkAddressBalance(a)}>{balance?.loading ? "Refreshing…" : "Refresh balance"}</button>}
              </div>
            </div>;
          }) : <button type="button" className="live-chart-empty" onClick={() => { setShowAddressForm(true); document.getElementById("connect-public-address")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} style={{ width: "100%", cursor: "pointer", textAlign: "left" }}>No public network addresses connected to this wallet. Tap here to add or connect an address →</button>}
        </div>
      </article>
    </div>
    <article className="panel action-panel" id="connect-public-address" style={showAddressForm ? { outline: "2px solid var(--accent, #f59e0b)" } : undefined}>
      <p className="feature-kicker">CONNECT PUBLIC ADDRESS</p>
      <h2>Attach a blockchain address</h2>
      <div className="security-note">Read-only tracking: this connects a public address to the wallet profile you select. It never imports a private key or enables signing.</div>
      <div className="feature-grid">
        <button type="button" className="secondary" disabled={busy} onClick={() => { setNetwork("ethereum"); setAddress("0xb6e8a3F11e0fd557fd14A28096fC0F6A62e25a1C"); setLabel("World Wallet AI read-only"); setShowAddressForm(true); setMessage("Existing World Wallet AI public address loaded. Select the correct wallet profile, then choose Connect address to save it to that profile."); }}>Use existing World Wallet AI address</button>
        <button type="button" className="secondary" disabled={busy || !walletId} onClick={connectPhantom}>{busy ? "Connecting…" : "Connect Phantom (Solana)"}</button>
      </div>
      {showAddressForm && <div className="feature-success">Review the public address and selected wallet before connecting. Saving it attaches the address to this wallet profile only.</div>}
      <div className="feature-grid">
        <label>Network<select value={network} onChange={e => setNetwork(e.target.value)}><option value="ethereum">Ethereum Mainnet</option><option value="sepolia">Ethereum Sepolia (testnet)</option><option value="solana_mainnet">Solana Mainnet</option><option value="solana_devnet">Solana Devnet (testnet)</option><option value="bnb">BNB Chain</option><option value="polygon">Polygon PoS Mainnet</option><option value="bitcoin">Bitcoin</option></select></label>
        <label>Public address<input value={address} onChange={e => setAddress(e.target.value)} placeholder={network === "bitcoin" ? "bc1… or 1… / 3…" : network === "solana_devnet" || network === "solana_mainnet" ? "Solana Base58 public address" : "0x…"}/></label>
      </div>
      <label>Label<input value={label} onChange={e => setLabel(e.target.value)} placeholder="primary"/></label>
      <button className="primary feature-submit" disabled={busy || !walletId || !address.trim()} onClick={addAddress}>{busy ? "Connecting…" : "Connect address →"}</button>
      <div className="security-note">Ethereum Sepolia and Solana Devnet are test networks. Solana Mainnet and Devnet are separate network identities; the backend checks each RPC cluster before returning balances. Configure WORLD_WALLET_SOLANA_MAINNET_RPC_URL separately from WORLD_WALLET_SOLANA_DEVNET_RPC_URL.</div>
      <div className="security-note">One Ethereum address can hold ETH plus many ERC-20 tokens. The token contract identifies the token; a separate wallet address is not required for each ERC-20 token.</div>
      <div className="security-note">The BALMZ-SOL-DEVNET mint is test-only and must not be used as the World Wallet AI presale asset. Register the real production BALMZ mint or contract only after its Mainnet deployment is verified; never substitute the Devnet mint.</div>
    </article>
  </section>;
}

function formatBaseUnitsExact(value, decimals = 9) {
  try {
    const amount = BigInt(String(value));
    const scale = 10n ** BigInt(decimals);
    const whole = (amount / scale).toString().replace(/\\B(?=(\\d{3})+(?!\\d))/g, ",");
    const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
    return whole + (fraction ? "." + fraction : "");
  } catch {
    return "Unavailable";
  }
}

function BalmzDeliveryAdminPanel({ accessToken, apiBaseUrl }) {
  const [deliveries, setDeliveries] = useState([]);
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/admin/balmz/presale/deliveries?state=active", {
        cache: "no-store", headers: await walletAuthHeaders(accessToken),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Admin access is required to view delivery attempts.");
      setDeliveries(Array.isArray(data.deliveries) ? data.deliveries : []);
    } catch (cause) {
      setError(cause.message || "Could not load the delivery queue.");
    } finally { setLoading(false); }
  };

  const approve = async delivery => {
    setBusyId(delivery.delivery_id); setError(""); setNotice("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/admin/balmz/presale/delivery/" + encodeURIComponent(delivery.delivery_id) + "/approve", {
        method: "POST", headers: await walletAuthHeaders(accessToken),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "The exact delivery message could not be approved.");
      setNotice("Exact message approved until " + new Date(data.approval_expires_at).toLocaleTimeString() + ". It is not signed or broadcast yet.");
      await refresh();
    } catch (cause) {
      setError(cause.message || "Could not approve the delivery.");
    } finally { setBusyId(""); }
  };

  const signAndSubmit = async delivery => {
    setBusyId(delivery.delivery_id); setError(""); setNotice("");
    try {
      const signed = await signPreparedSolanaDelivery({
        unsignedTransactionBase64: delivery.unsigned_transaction_base64,
        expectedAuthority: delivery.authority_address,
        expectedTransfer: {
          sourceTokenAccount: delivery.source_token_account,
          mintAddress: delivery.mint_address,
          destinationTokenAccount: delivery.destination_token_account,
          amountBaseUnits: delivery.amount_base_units,
          decimals: delivery.decimals,
        },
      });
      const response = await fetch(apiBaseUrl + "/api/v1/admin/balmz/presale/delivery/" + encodeURIComponent(delivery.delivery_id) + "/submit", {
        method: "POST",
        headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ signed_transaction_base64: signed.signedTransactionBase64 }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "The signed transaction was not accepted.");
      setNotice("Signed transaction submitted once. Awaiting finalized on-chain reconciliation; signature: " + (data.tx_signature || "pending"));
      await refresh();
    } catch (cause) {
      setError(cause.message || "Wallet signing or submission failed. Do not retry an ambiguous transaction; refresh its state first.");
    } finally { setBusyId(""); }
  };

  return <article className="panel presale-delivery-admin-panel">
    <div className="panel-head">
      <div><h2>Admin token-delivery signing</h2><span>Restricted by the backend admin role and all six delivery release gates.</span></div>
      <button type="button" className="secondary" disabled={loading || Boolean(busyId)} onClick={refresh}>{loading ? "Loading…" : "Refresh admin queue"}</button>
    </div>
    {error && <div className="feature-error" role="alert">{error}</div>}
    {notice && <div className="security-note" role="status">{notice}</div>}
    {deliveries.length === 0 ? <div className="live-chart-empty">No active delivery previews loaded. Admin refresh is read-only.</div> : <div className="tool-list">
      {deliveries.map(delivery => <div className="tool-row" key={delivery.delivery_id}>
        <div>
          <b>{formatBaseUnitsExact(delivery.amount_base_units, Number(delivery.decimals))} BALMZ-SOL · {delivery.state}</b>
          <small>Recipient: {delivery.recipient_address}</small>
          <small>Mint: {delivery.mint_address}</small>
          <small>Message SHA-256: {delivery.message_sha256}</small>
          {delivery.tx_signature && <small>Transaction: {delivery.tx_signature}</small>}
          {delivery.failure_code && <small>Review required: {delivery.failure_code}</small>}
        </div>
        <div className="presale-treasury-actions">
          {delivery.state === "prepared" && <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => approve(delivery)}>{busyId === delivery.delivery_id ? "Approving…" : "Approve exact message"}</button>}
          {delivery.state === "approved" && delivery.unsigned_transaction_base64 && <button type="button" className="primary" disabled={Boolean(busyId)} onClick={() => signAndSubmit(delivery)}>{busyId === delivery.delivery_id ? "Waiting for wallet…" : "Review, sign & submit"}</button>}
        </div>
      </div>)}
    </div>}
    <div className="security-note">The connected Solana wallet must be the configured source-account authority and fee payer. The wallet reviews and signs locally; the API never receives private keys. A broadcast timeout is not retried automatically.</div>
  </article>;
}

export default function FeaturePage({ accountName = "", accountEmail = "", selectedAsset, selectedCoin, setSelectedCoin, walletCoinCatalog, marketPrices = {}, marketPricesUpdatedAt, marketPricesError, marketPricesLoading = false, refreshMarketPrices, focusedTransaction, setFocusedTransaction, active, wallet, walletBalanceText = null, walletBalanceCaption = "", unpricedAssets = [], walletRefreshMessage = "", syncedBalanceAssets = [], syncedBalanceNetworks = [], assets, activity, accessToken, apiBaseUrl, setActive, onTransactionsUpdated, onWalletUpdated, accountUserId = "" }) {
  const activeWalletId = String(wallet?.wallet_id || wallet?.id || wallet?.walletId || "");
  const activeWalletContextRef = useRef(activeWalletId);
  activeWalletContextRef.current = activeWalletId;
  const [asset, setAsset] = useState(selectedAsset || assets[0]?.symbol || "BALMZ");
  const [marketSearch, setMarketSearch] = useState("");
  const [presaleStatus, setPresaleStatus] = useState(null);
  const [presaleStatusError, setPresaleStatusError] = useState("");
  const [presaleStatusBusy, setPresaleStatusBusy] = useState(false);
  const [presaleStatusCheckedAt, setPresaleStatusCheckedAt] = useState(null);
  const [presaleDelivery, setPresaleDelivery] = useState(null);
  const [presaleDeliveryBusy, setPresaleDeliveryBusy] = useState(false);
  const [presaleDeliveryError, setPresaleDeliveryError] = useState("");
  const [presaleRecipientSelections, setPresaleRecipientSelections] = useState({});
  const [presalePrepareBusy, setPresalePrepareBusy] = useState("");
  const [presalePrepareNotice, setPresalePrepareNotice] = useState("");
  const [presaleBudgetUsd, setPresaleBudgetUsd] = useState("70");
  const [presaleInterest, setPresaleInterest] = useState(null);
  const [presaleInterestBusy, setPresaleInterestBusy] = useState(false);
  const [presaleInterestLoading, setPresaleInterestLoading] = useState(false);
  const [presaleInterestError, setPresaleInterestError] = useState("");
  const [presaleInterestMessage, setPresaleInterestMessage] = useState("");
  const [amount, setAmount] = useState("");
  const [destination, setDestination] = useState("");
  const [network, setNetwork] = useState(() => networksForAsset(assets[0]?.symbol || "BALMZ")[0]?.value || "ethereum");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [addresses, setAddresses] = useState(() => []);
  const [withdrawalAddresses, setWithdrawalAddresses] = useState([]);
  const [selectedSourceAddress, setSelectedSourceAddress] = useState("");
  const [receiveNetwork, setReceiveNetwork] = useState("all");
  const [swapFrom, setSwapFrom] = useState("BALMZ");
  const [swapTo, setSwapTo] = useState("ETH");
  const [swapAmount, setSwapAmount] = useState("");
  const [swapNotice, setSwapNotice] = useState("");
  const [swapQuote, setSwapQuote] = useState(null);
  const [swapQuoteBusy, setSwapQuoteBusy] = useState(false);
  const [swapQuoteError, setSwapQuoteError] = useState("");
  const swapQuoteGenerationRef = useRef(0);
  const [okxDexQuote, setOkxDexQuote] = useState(null);
  const [okxDexQuoteBusy, setOkxDexQuoteBusy] = useState(false);
  const [okxDexQuoteError, setOkxDexQuoteError] = useState("");
  const okxDexQuoteGenerationRef = useRef(0);
  const [addressMessage, setAddressMessage] = useState("");
  const [okxProvider, setOkxProvider] = useState(null);
  const [okxAccount, setOkxAccount] = useState("");
  const [okxChainId, setOkxChainId] = useState(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const transactionActionGenerationRef = useRef(0);
  const portfolioRefreshGenerationRef = useRef(0);
  useEffect(() => {
    portfolioRefreshGenerationRef.current += 1;
    setSyncBusy(false);
    setSyncMessage("");
  }, [activeWalletId]);
  const [syncMessage, setSyncMessage] = useState("");
  const [historyTransactions, setHistoryTransactions] = useState([]);
  const [historyPagination, setHistoryPagination] = useState({ limit: 50, offset: 0, total: 0, has_more: false, next_offset: null });
  const historyRequestGenerationRef = useRef(0);
  const [walletReconciliation, setWalletReconciliation] = useState(null);
  const [walletReconciliationBusy, setWalletReconciliationBusy] = useState(false);
  const [walletReconciliationError, setWalletReconciliationError] = useState("");
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyTypeFilter, setHistoryTypeFilter] = useState("all");
  const [historyStatusFilter, setHistoryStatusFilter] = useState("all");
  const [historySearch, setHistorySearch] = useState("");
  const [copiedAddress, setCopiedAddress] = useState("");
  const [devnetDepositSignature, setDevnetDepositSignature] = useState("");
  const [devnetDepositBusy, setDevnetDepositBusy] = useState(false);
  const [devnetDepositMessage, setDevnetDepositMessage] = useState("");
  const [devnetDepositResult, setDevnetDepositResult] = useState(null);
  const [toolItems, setToolItems] = useState([]);
  const [requestItems, setRequestItems] = useState([]);
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [chainResult, setChainResult] = useState(null);
  const [proofData, setProofData] = useState(null);
  const [apiKeyBalance, setApiKeyBalance] = useState(null);
  const [apiKeyBalanceBusy, setApiKeyBalanceBusy] = useState(false);
  const [apiKeyBalanceMessage, setApiKeyBalanceMessage] = useState("");
  const [userApiKeys, setUserApiKeys] = useState([]);
  const [userApiKeyName, setUserApiKeyName] = useState("My API key");
  const [existingUserApiKey, setExistingUserApiKey] = useState("");
  const [createdUserApiKey, setCreatedUserApiKey] = useState("");
  const [userApiKeyMessage, setUserApiKeyMessage] = useState("");
  const [userApiKeysBusy, setUserApiKeysBusy] = useState(false);
  const [coingeckoKeys, setCoingeckoKeys] = useState([]);
  const [coingeckoKeyName, setCoingeckoKeyName] = useState("CoinGecko key");
  const [coingeckoKeyValue, setCoingeckoKeyValue] = useState("");
  const [coingeckoBaseUrl, setCoingeckoBaseUrl] = useState("https://api.coingecko.com/api/v3");
  const [coingeckoKeyBusy, setCoingeckoKeyBusy] = useState(false);
  const [coingeckoKeyMessage, setCoingeckoKeyMessage] = useState("");
  const [walletProfiles, setWalletProfiles] = useState([]);
  const [targetWalletId, setTargetWalletId] = useState("");
  const [toolBusy, setToolBusy] = useState(false);
  const [adminData, setAdminData] = useState(null);
  const [walletAuditData, setWalletAuditData] = useState(null);
  const [walletAuditBusy, setWalletAuditBusy] = useState(false);
  const [walletAuditError, setWalletAuditError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [adminSearch, setAdminSearch] = useState("");
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [announcementEnabled, setAnnouncementEnabled] = useState(false);
  const [adminSaveBusy, setAdminSaveBusy] = useState(false);
  const [adminSaveMessage, setAdminSaveMessage] = useState("");
  const [nftProviderTest, setNftProviderTest] = useState(null);
  const [nftProviderTestBusy, setNftProviderTestBusy] = useState(false);
  const [nftProviderTestError, setNftProviderTestError] = useState("");
  const [etherscanProviderTest, setEtherscanProviderTest] = useState(null);
  const [etherscanProviderTestBusy, setEtherscanProviderTestBusy] = useState(false);
  const [etherscanProviderTestError, setEtherscanProviderTestError] = useState("");
  const [supportTitle, setSupportTitle] = useState("");
  const [supportDetails, setSupportDetails] = useState("");
  const [supportSubmitBusy, setSupportSubmitBusy] = useState(false);
  const [supportSubmitMessage, setSupportSubmitMessage] = useState("");
  const [supportItems, setSupportItems] = useState([]);
  const [supportLoadError, setSupportLoadError] = useState("");
  const [nftNetwork, setNftNetwork] = useState("ethereum");
  const [nftData, setNftData] = useState(null);
  const [nftBusy, setNftBusy] = useState(false);
  const [nftError, setNftError] = useState("");
  const [nftRefresh, setNftRefresh] = useState(0);
  const [miningInterest, setMiningInterest] = useState(null);
  const [miningBusy, setMiningBusy] = useState(false);
  const [miningLoadBusy, setMiningLoadBusy] = useState(false);
  const [miningMessage, setMiningMessage] = useState("");
  const [miningError, setMiningError] = useState("");
  const requestKeyRef = useRef("");
  const walletReconciliationRequestRef = useRef(0);
  const walletAuditRequestRef = useRef(0);

  async function loadWalletReconciliation() {
    if (!accessToken) return;
    const requestId = ++walletReconciliationRequestRef.current;
    setWalletReconciliation(null);
    setWalletReconciliationBusy(true);
    setWalletReconciliationError("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/wallet/reconciliation", {
        headers: { Authorization: "Bearer " + accessToken },
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Wallet reconciliation could not be loaded.");
      if (requestId === walletReconciliationRequestRef.current) setWalletReconciliation(data);
    } catch (error) {
      if (requestId === walletReconciliationRequestRef.current) {
        setWalletReconciliationError(error.message || "Wallet reconciliation could not be loaded.");
      }
    } finally {
      if (requestId === walletReconciliationRequestRef.current) setWalletReconciliationBusy(false);
    }
  }

  async function loadAdminWalletAudit() {
    if (!accessToken) return;
    const requestId = ++walletAuditRequestRef.current;
    setWalletAuditData(null);
    setWalletAuditBusy(true);
    setWalletAuditError("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/admin/wallet-audit?limit=50&offset=0", {
        headers: { Authorization: "Bearer " + accessToken },
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Wallet audit events could not be loaded.");
      if (requestId === walletAuditRequestRef.current) setWalletAuditData(data);
    } catch (error) {
      if (requestId === walletAuditRequestRef.current) {
        setWalletAuditError(error.message || "Wallet audit events could not be loaded.");
      }
    } finally {
      if (requestId === walletAuditRequestRef.current) setWalletAuditBusy(false);
    }
  }

  useEffect(() => {
    const activeWalletId = wallet?.wallet_id || wallet?.id;
    setSelectedSourceAddress("");
    if (!activeWalletId || !accessToken) { setWithdrawalAddresses([]); return; }
    let cancelled = false;
    fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(activeWalletId) + "/addresses", { headers: { Authorization: "Bearer " + accessToken } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Could not load attached wallet addresses.");
        if (!cancelled) setWithdrawalAddresses(Array.isArray(data.addresses) ? data.addresses : []);
      })
      .catch(() => { if (!cancelled) setWithdrawalAddresses([]); });
    return () => { cancelled = true; };
  }, [wallet?.wallet_id, wallet?.id, apiBaseUrl, accessToken]);

  useEffect(() => {
    if (active !== "BALMZ Presale" || !accessToken) return;
    let cancelled = false;
    fetch(apiBaseUrl + "/api/v1/balmz/presale/status", { cache: "no-store", headers: { Authorization: "Bearer " + accessToken } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Could not load BALMZ presale status.");
        if (!cancelled) { setPresaleStatus(data); setPresaleStatusError(""); setPresaleStatusCheckedAt(new Date().toISOString()); }
      })
      .catch(error => { if (!cancelled) setPresaleStatusError(error.message || "Could not load BALMZ presale status."); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken]);

  useEffect(() => {
    if (active !== "BALMZ Presale" || !accessToken) return undefined;
    let cancelled = false;
    setPresaleInterestLoading(true);
    setPresaleInterest(null);
    setPresaleInterestError("");
    fetch(apiBaseUrl + "/api/v1/request-center", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Presale interest status could not be loaded.");
        const existing = (Array.isArray(data.requests) ? data.requests : []).find(item =>
          item.kind === "other" && item.title === "BALMZ Presale early access"
        ) || null;
        if (!cancelled) setPresaleInterest(existing);
      })
      .catch(error => { if (!cancelled) setPresaleInterestError(error.message || "Presale interest status could not be loaded."); })
      .finally(() => { if (!cancelled) setPresaleInterestLoading(false); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken, wallet?.wallet_id, wallet?.id]);

  useEffect(() => {
    if (active !== "API Keys" || !accessToken) return;
    let cancelled = false;
    fetch(apiBaseUrl + "/api/v1/api-keys", { headers: { Authorization: "Bearer " + accessToken } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Could not load API keys.");
        if (!cancelled) setUserApiKeys(data.keys || []);
      })
      .catch(error => { if (!cancelled) setUserApiKeyMessage(error.message || "Could not load API keys."); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken]);

  useEffect(() => {
    if (active !== "API Keys" || !accessToken) return;
    let cancelled = false;
    fetch(apiBaseUrl + "/api/v1/coingecko-keys", { headers: { Authorization: "Bearer " + accessToken } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "CoinGecko key manager is unavailable.");
        if (!cancelled) setCoingeckoKeys(data.keys || []);
      })
      .catch(error => { if (!cancelled) setCoingeckoKeyMessage(error.message || "CoinGecko key manager is unavailable."); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken]);

  useEffect(() => {
    const adminEndpoints = {
      "Admin Editor": "/api/v1/admin/announcement",
      "User Management": "/api/v1/admin/users",
      "System Settings": "/api/v1/admin/settings",
      "Logs & Activity": "/api/v1/admin/activity",
      "Role Management": "/api/v1/admin/roles",
    };
    const endpoint = adminEndpoints[active];
    if (!endpoint || !accessToken) return undefined;
    let cancelled = false;
    setAdminBusy(true);
    setAdminError("");
    setAdminSaveMessage("");
    fetch(apiBaseUrl + endpoint, { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Administrative data could not be loaded.");
        if (cancelled) return;
        setAdminData(data);
        if (active === "Admin Editor") {
          const announcement = data.announcement || {};
          setAnnouncementTitle(announcement.title || "");
          setAnnouncementBody(announcement.body || "");
          setAnnouncementEnabled(Boolean(announcement.enabled));
        }
      })
      .catch(error => { if (!cancelled) setAdminError(error.message || "Administrative data could not be loaded."); })
      .finally(() => { if (!cancelled) setAdminBusy(false); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken]);

  useEffect(() => {
    if (active !== "Support Center" || !accessToken) return undefined;
    let cancelled = false;
    setSupportLoadError("");
    fetch(apiBaseUrl + "/api/v1/request-center", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Support requests could not be loaded.");
        if (!cancelled) setSupportItems(Array.isArray(data.requests) ? data.requests.filter(item => item.kind === "support") : []);
      })
      .catch(error => { if (!cancelled) setSupportLoadError(error.message || "Support requests could not be loaded."); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken]);

  useEffect(() => {
    if (active !== "Token Mining" || !accessToken) return undefined;
    let cancelled = false;
    setMiningLoadBusy(true);
    setMiningInterest(null);
    setMiningError("");
    fetch(apiBaseUrl + "/api/v1/request-center", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Mining interest status could not be loaded.");
        const requests = Array.isArray(data.requests) ? data.requests : [];
        const existing = requests.find(item => item.kind === "other" && item.title === "BALMZ Token Mining early access") || null;
        if (!cancelled) setMiningInterest(existing);
      })
      .catch(error => { if (!cancelled) setMiningError(error.message || "Mining interest status could not be loaded."); })
      .finally(() => { if (!cancelled) setMiningLoadBusy(false); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken, wallet?.wallet_id, wallet?.id]);

  useEffect(() => {
    if (active !== "NFTs" || !accessToken) return undefined;
    let cancelled = false;
    setNftBusy(true);
    setNftError("");
    fetch(apiBaseUrl + "/api/v1/wallet/nfts?network=" + encodeURIComponent(nftNetwork), { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "NFT collection could not be loaded.");
        if (!cancelled) setNftData(data);
      })
      .catch(error => { if (!cancelled) { setNftData(null); setNftError(error.message || "NFT collection could not be loaded."); } })
      .finally(() => { if (!cancelled) setNftBusy(false); });
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken, nftNetwork, nftRefresh]);

  useEffect(() => {
    if (selectedAsset && selectedAsset !== asset) setAsset(selectedAsset);
  }, [selectedAsset]);

  useEffect(() => {
    const options = networksForAsset(asset);
    if (options.length && !options.some(item => item.value === network)) setNetwork(options[0].value);
  }, [asset]);

  useEffect(() => {
    const syncLocalReceiveAddresses = () => {
      const localAddresses = getLocalReceiveAddresses(activeWalletId, accountUserId);
      setAddresses(previous => [...localAddresses, ...previous.filter(item => !item.local)].filter((item, index, all) =>
        item?.address && item?.network &&
        all.findIndex(other => other.network === item.network && String(other.address).toLowerCase() === String(item.address).toLowerCase()) === index
      ));
    };
    syncLocalReceiveAddresses();
    window.addEventListener("world-wallet-external-connection-updated", syncLocalReceiveAddresses);
    window.addEventListener("world-wallet-local-vault-updated", syncLocalReceiveAddresses);
    window.addEventListener("storage", syncLocalReceiveAddresses);
    return () => {
      window.removeEventListener("world-wallet-external-connection-updated", syncLocalReceiveAddresses);
      window.removeEventListener("world-wallet-local-vault-updated", syncLocalReceiveAddresses);
      window.removeEventListener("storage", syncLocalReceiveAddresses);
    };
  }, [activeWalletId, accountUserId]);

  useEffect(() => {
    if (active !== "Receive" && active !== "Deposit") return;
    let cancelled = false;
    const initialLocalAddresses = getLocalReceiveAddresses(activeWalletId, accountUserId);
    setAddresses(initialLocalAddresses);
    const loadAddresses = async () => {
      if (!activeWalletId) {
        setAddresses(initialLocalAddresses);
        setAddressMessage("Select an active wallet before loading receiving addresses.");
        return;
      }
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(activeWalletId) + "/addresses", {
          headers: await walletAuthHeaders(accessToken),
        });
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok) throw new Error(data.detail || "Unable to load addresses for the selected wallet.");
        if (String(data.wallet_id || "") !== String(activeWalletId)) {
          throw new Error("The address response belongs to a different wallet. No server addresses were displayed.");
        }
        if (!Array.isArray(data.addresses)) {
          throw new Error("The selected wallet returned an invalid address list. Retry the address refresh.");
        }
        const serverAddresses = data.addresses.filter(item => item && typeof item.address === "string" && item.address.trim() && typeof item.network === "string" && item.network.trim());
        const freshLocalAddresses = getLocalReceiveAddresses(activeWalletId, accountUserId);
        const combined = [...freshLocalAddresses, ...serverAddresses].filter((item, index, all) =>
          item?.address && item?.network &&
          all.findIndex(other => other.network === item.network && String(other.address).toLowerCase() === String(item.address).toLowerCase()) === index
        );
        setAddresses(combined);
        setAddressMessage(ok
          ? (freshLocalAddresses.length ? "Receiving addresses loaded for this wallet. Mainnet and testnet/devnet addresses remain separate." : (data.message || ""))
          : (data.detail || "Showing locally generated addresses for the selected wallet; server sync is unavailable."));
      } catch {
        if (!cancelled) {
          const freshLocalAddresses = getLocalReceiveAddresses(activeWalletId, accountUserId);
          setAddresses(freshLocalAddresses);
          setAddressMessage(freshLocalAddresses.length
            ? "Showing the locally generated addresses for the selected wallet. Server address refresh is unavailable."
            : "No generated wallet address is available yet. Create a complete self-custody wallet to generate its addresses.");
        }
      }
    };
    loadAddresses();
    return () => { cancelled = true; };
  }, [active, apiBaseUrl, accessToken, activeWalletId, accountUserId]);
  function persistExternalConnection(connection) {
    try {
      const existing = getSavedExternalConnections();
      const scopedConnection = { ...connection, walletId: activeWalletId };
      if (scopedConnection?.address && Number.isFinite(Number(scopedConnection.chainId)) && activeWalletId) {
        const next = [...existing.filter(item => !(
          String(item.walletId || "") === activeWalletId &&
          Number(item.chainId) === Number(scopedConnection.chainId) &&
          item.address.toLowerCase() === scopedConnection.address.toLowerCase()
        )), scopedConnection];
        localStorage.setItem("world_wallet_external_connections_v2", JSON.stringify(next));
        localStorage.setItem("world_wallet_external_connection_v1", JSON.stringify(scopedConnection));
      }
    } catch {}
    window.dispatchEvent(new CustomEvent("world-wallet-external-connection-updated", { detail: connection || null }));
  }

  async function loadTransactionHistory({ offset = 0, append = false } = {}) {
    const requestGeneration = ++historyRequestGenerationRef.current;
    const requestedWalletId = activeWalletContextRef.current;
    if (!accessToken) {
      setHistoryTransactions([]);
      setHistoryPagination({ limit: 50, offset: 0, total: 0, has_more: false, next_offset: null });
      setHistoryError("Sign in to load transaction history.");
      setHistoryBusy(false);
      return false;
    }
    if (!requestedWalletId) {
      setHistoryTransactions([]);
      setHistoryPagination({ limit: 50, offset: 0, total: 0, has_more: false, next_offset: null });
      setHistoryError("Select an active wallet to load transaction history.");
      setHistoryBusy(false);
      return false;
    }
    setHistoryBusy(true);
    setHistoryError("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/transactions?limit=50&offset=" + offset, {
        headers: await walletAuthHeaders(accessToken),
        cache: "no-store",
      });
      const data = await response.json();
      if (requestGeneration !== historyRequestGenerationRef.current) return false;
      if (requestedWalletId !== activeWalletContextRef.current) return false;
      if (!response.ok) throw new Error(data.detail || "Could not load transaction history.");
      if (!Array.isArray(data.transactions)) {
        throw new Error("The transaction service returned an invalid history list. No empty history was assumed.");
      }
      const rawPagination = data.pagination;
      const nextOffset = rawPagination?.next_offset;
      const validPagination = rawPagination && typeof rawPagination === "object" && !Array.isArray(rawPagination) &&
        Number.isSafeInteger(rawPagination.limit) && rawPagination.limit > 0 && rawPagination.limit <= 100 &&
        Number.isSafeInteger(rawPagination.offset) && rawPagination.offset === offset &&
        Number.isSafeInteger(rawPagination.total) && rawPagination.total >= 0 &&
        typeof rawPagination.has_more === "boolean" &&
        (nextOffset === null || (Number.isSafeInteger(nextOffset) && nextOffset >= 0)) &&
        rawPagination.total >= offset + data.transactions.length &&
        rawPagination.has_more === (offset + data.transactions.length < rawPagination.total) &&
        (!rawPagination.has_more || nextOffset === offset + data.transactions.length);
      if (!validPagination) {
        throw new Error("The transaction service returned inconsistent pagination metadata. Refresh history before continuing.");
      }
      const rows = data.transactions.map(item => {
        if (!item || typeof item !== "object" || item.id === null || item.id === undefined || typeof item.type !== "string") {
          throw new Error("The transaction service returned a malformed record. No transaction was inferred.");
        }
        const parsedTime = item.time ? Date.parse(item.time) : NaN;
        return {
          ...item,
          raw_amount: item.raw_amount ?? item.amount,
          time: Number.isFinite(parsedTime) ? new Date(parsedTime).toLocaleString() : "Time unavailable",
        };
      });
      if (requestGeneration !== historyRequestGenerationRef.current || requestedWalletId !== activeWalletContextRef.current) return false;
      setHistoryTransactions(previous => append ? [...previous, ...rows.filter(row => !previous.some(old => String(old.id) === String(row.id)))] : rows);
      setHistoryPagination({
        limit: rawPagination.limit,
        offset: rawPagination.offset,
        total: rawPagination.total,
        has_more: rawPagination.has_more,
        next_offset: rawPagination.next_offset,
      });
      return true;
    } catch (error) {
      if (requestGeneration === historyRequestGenerationRef.current && requestedWalletId === activeWalletContextRef.current) {
        setHistoryError(error.message || "Could not load transaction history.");
      }
      return false;
    } finally {
      if (requestGeneration === historyRequestGenerationRef.current && requestedWalletId === activeWalletContextRef.current) {
        setHistoryBusy(false);
      }
    }
  }

  async function syncDepositHistory() {
    const requestedWalletId = activeWalletContextRef.current;
    const requestedAsset = String(asset || "").toUpperCase();
    const requestedNetwork = receiveNetwork;
    if (!accessToken) {
      setSyncMessage("Sign in to sync verified incoming transaction history.");
      return;
    }
    if (!requestedWalletId) {
      setSyncMessage("Select an active wallet before syncing incoming transaction history.");
      return;
    }

    setSyncBusy(true);
    setSyncMessage("");
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/transactions/sync", {
        method: "POST",
        headers: await walletAuthHeaders(accessToken),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (requestedWalletId !== activeWalletContextRef.current) return;
      if (!response.ok) throw new Error(data.detail || "Verified wallet transaction sync failed.");
      if (!Array.isArray(data.imported) || !Array.isArray(data.transactions)) {
        throw new Error("The transaction sync response was incomplete. Deposit status remains unchanged.");
      }

      onTransactionsUpdated?.(data.transactions);
      if (data.wallet && Array.isArray(data.assets)) {
        onWalletUpdated?.({ wallet: data.wallet, assets: data.assets, updates: data.updates || [] });
      }
      const historyLoaded = await loadTransactionHistory({ offset: 0, append: false });
      if (requestedWalletId !== activeWalletContextRef.current) return;

      const incomingMatches = data.imported.filter(item =>
        String(item?.type || "").toLowerCase() === "received" &&
        String(item?.asset || "").toUpperCase() === requestedAsset &&
        (requestedNetwork === "all" || String(item?.network || "").trim().toLowerCase().replace(/[\s-]+/g, "_") === String(requestedNetwork).trim().toLowerCase().replace(/[\s-]+/g, "_"))
      );
      const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
      const summary = incomingMatches.length
        ? "Sync returned " + incomingMatches.length + " incoming " + requestedAsset + " record(s) for the selected network filter. Review each saved status and confirmation count below."
        : "Sync completed without returning a matching incoming " + requestedAsset + " record for this filter. This does not prove that no deposit exists; check the transaction hash and retry after the chain scan catches up.";
      const messages = [];
      if (data.status === "synced_with_warnings" || warnings.length) {
        messages.push("PARTIAL SYNC — " + (warnings.length ? warnings.join(" • ") : "one or more network scans returned warnings."));
      }
      messages.push(summary);
      if (!historyLoaded) messages.push("The scan completed, but saved incoming history could not be reloaded. Use the history Retry control.");
      setSyncMessage(messages.join(" "));
    } catch (error) {
      if (requestedWalletId === activeWalletContextRef.current) {
        setSyncMessage(error?.message || "Verified incoming transaction sync failed. Deposit status remains unchanged.");
      }
    } finally {
      // The sync state is shared by Deposit and Transactions. Always release it,
      // even when this response belongs to the wallet that was just switched away.
      setSyncBusy(false);
    }
  }

  async function verifyDevnetDeposit() {
    const txSignature = devnetDepositSignature.trim();
    if (!txSignature) {
      setDevnetDepositMessage("Paste the Solana Devnet transaction signature first.");
      return;
    }
    if (!accessToken) {
      setDevnetDepositMessage("Sign in again before verifying a deposit.");
      return;
    }

    setDevnetDepositBusy(true);
    setDevnetDepositMessage("");
    setDevnetDepositResult(null);
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/deposits/solana-devnet/verify", {
        method: "POST",
        headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ tx_signature: txSignature }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not verify the Solana Devnet deposit.");

      if (data.status === "pending") {
        setDevnetDepositMessage(data.message || "Transaction details are not final yet; no deposit was recorded.");
        return;
      }

      setDevnetDepositResult(data);
      let statusMessage = data.replayed
        ? "This Devnet deposit was already recorded (" + number(data.amount) + " BALMZ-SOL-DEVNET); no duplicate activity was added."
        : "Finalized Devnet deposit recorded: " + number(data.amount) + " BALMZ-SOL-DEVNET.";
      statusMessage += " Devnet tokens do not fund Mainnet transactions.";

      try {
        const refreshResponse = await fetch(apiBaseUrl + "/api/v1/wallet/refresh", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
        });
        const refreshed = await refreshResponse.json();
        if (refreshResponse.ok) {
          onWalletUpdated?.({ wallet: refreshed.wallet, assets: refreshed.assets || [], updates: refreshed.updates || [] });
          onTransactionsUpdated?.(refreshed.transactions || []);
          statusMessage += " Wallet balance refreshed.";
        } else {
          statusMessage += " Use Refresh to reload the wallet balance.";
        }
      } catch {
        statusMessage += " The deposit is recorded; refresh the wallet display to reload the balance.";
      }
      setDevnetDepositMessage(statusMessage);
    } catch (error) {
      setDevnetDepositMessage(error?.message || "Could not verify the Solana Devnet deposit.");
    } finally {
      setDevnetDepositBusy(false);
    }
  }

  useEffect(() => {
    if (!["Transactions", "Receive", "Deposit", "Proof of Reserves"].includes(active)) return undefined;
    // Never let a response from the previous active wallet overwrite this wallet's
    // transaction list. The API scopes rows to the server-side active wallet.
    historyRequestGenerationRef.current += 1;
    setHistoryTransactions([]);
    setHistoryPagination({ limit: 50, offset: 0, total: 0, has_more: false, next_offset: null });
    setHistoryError("");
    if (!accessToken || !activeWalletId) {
      setHistoryBusy(false);
      setHistoryError(!accessToken ? "Sign in to load transaction history." : "Select an active wallet to load transaction history.");
      return () => { historyRequestGenerationRef.current += 1; };
    }
    loadTransactionHistory({ offset: 0, append: false });
    return () => { historyRequestGenerationRef.current += 1; };
  }, [active, accessToken, apiBaseUrl, activeWalletId]);

  useEffect(() => {
    if (active !== "Transactions" || !accessToken) return;
    loadWalletReconciliation();
  }, [active, accessToken, apiBaseUrl, wallet?.wallet_id, wallet?.id]);

  useEffect(() => {
    if (active !== "Logs & Activity" || !accessToken) return;
    loadAdminWalletAudit();
  }, [active, accessToken, apiBaseUrl]);

  useEffect(() => {
    if (active !== "Request Center" || !accessToken) return;
    let cancelled = false;
    setRequestBusy(true);
    setRequestError("");
    fetch(apiBaseUrl + "/api/v1/request-center", {
      headers: { Authorization: "Bearer " + accessToken },
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load requests.");
        if (!cancelled) setRequestItems(Array.isArray(data.requests) ? data.requests : []);
      })
      .catch(error => {
        if (!cancelled) setRequestError(error.message || "Unable to load requests.");
      })
      .finally(() => {
        if (!cancelled) setRequestBusy(false);
      });
    return () => { cancelled = true; };
  }, [active, accessToken, apiBaseUrl]);

  const selectableWalletAssets = [...RECEIVE_ASSET_OPTIONS, ...(walletCoinCatalog || []), ...(assets || [])]
    .filter((item, index, all) => item?.symbol && all.findIndex(other => other?.symbol === item.symbol) === index);
  const normalizeHistoryNetwork = value => String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const selectedIncomingHistory = historyTransactions.filter(item =>
    String(item.type || "").toLowerCase() === "received" &&
    String(item.asset || item.symbol || "").toUpperCase() === String(asset || "").toUpperCase() &&
    (receiveNetwork === "all" || normalizeHistoryNetwork(item.network) === normalizeHistoryNetwork(receiveNetwork))
  );
  const renderIncomingHistoryPanel = (title, emptyMessage) => (
    <article className="panel transaction-panel wallet-inline-history">
      <div className="panel-head"><div><h2>{title}</h2><span>Verified incoming records for {asset}{receiveNetwork === "all" ? "" : " · " + receiveNetwork}</span></div><button type="button" className="secondary" onClick={() => loadTransactionHistory({ offset: 0, append: false })} disabled={historyBusy}>{historyBusy ? "Loading…" : "↻ Refresh"}</button></div>
      {historyError && <div role="status" className="feature-error">{historyError} <button type="button" className="secondary" onClick={() => loadTransactionHistory({ offset: 0, append: false })} disabled={historyBusy}>Retry</button></div>}
      {historyBusy && historyTransactions.length === 0 ? <div className="live-chart-empty">Loading saved deposit history…</div> : selectedIncomingHistory.length ? selectedIncomingHistory.map((item, index) => (
        <div role="button" tabIndex={0} className="transaction-row transaction-chain-row transaction-row-clickable" key={item.tx_hash || item.id || index} onClick={() => setFocusedTransaction?.(item)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setFocusedTransaction?.(item); } }} aria-label={"View received transaction details for " + (item.asset || asset)}>
          <span className="activity-icon">↓</span>
          <div className="transaction-main"><b>{item.asset || item.symbol || asset} received</b><small>{item.description || "Incoming wallet transaction"}</small>{item.reference && <small>Receipt reference: <code>{item.reference}</code></small>}{item.tx_hash && <code title={item.tx_hash}>{item.tx_hash}</code>}</div>
          <strong className="positive">{Number(item.raw_amount ?? item.amount) >= 0 ? "+" : ""}{number(Math.abs(Number(item.raw_amount ?? item.amount)))} {item.asset || item.symbol || asset}</strong>
          <div className="transaction-meta"><span className={item.status === "confirmed" || item.status === "settled" ? "positive" : item.status === "failed" || item.status === "reorged" ? "negative" : "neutral"}>{item.status || "recorded"}{item.confirmations ? " · " + item.confirmations + " confirmations" : ""}</span>{item.network && <small>{item.network}</small>}{transactionExplorerUrl(item) && <a href={transactionExplorerUrl(item)} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>View on explorer ↗</a>}<small>{item.time || "Time unavailable"}</small></div>
        </div>
      )) : <div className="live-chart-empty">{historyError ? "History could not be loaded. Retry to check again." : emptyMessage}</div>}
      {historyPagination.has_more && <div className="transaction-filter-bar"><span>More records are available ({historyPagination.total} total wallet transactions).</span><button type="button" className="secondary" disabled={historyBusy} onClick={() => loadTransactionHistory({ offset: historyPagination.next_offset ?? historyTransactions.length, append: true })}>{historyBusy ? "Loading…" : "Load more history"}</button></div>}
    </article>
  );

  const selectedWalletAsset = assets.find(item => item.symbol === asset && item.network === network) || assets.find(item => item.symbol === asset) || null;
  const rawSelectedAssetAvailable = selectedWalletAsset?.available_balance ?? selectedWalletAsset?.available ?? selectedWalletAsset?.balance;
  const parsedSelectedAssetAvailable = rawSelectedAssetAvailable === null || rawSelectedAssetAvailable === undefined || rawSelectedAssetAvailable === ""
    ? NaN
    : Number(rawSelectedAssetAvailable);
  const selectedAssetAvailable = Number.isFinite(parsedSelectedAssetAvailable) && parsedSelectedAssetAvailable >= 0
    ? parsedSelectedAssetAvailable
    : null;
  const parsedAmountForGuard = Number(amount);
  const amountExceedsAvailable = selectedAssetAvailable !== null && Number.isFinite(parsedAmountForGuard) && parsedAmountForGuard > selectedAssetAvailable;
  const amountInvalid = amount !== "" && (!Number.isFinite(parsedAmountForGuard) || parsedAmountForGuard <= 0);

  function useMaxAvailable() {
    if (!selectedWalletAsset || selectedAssetAvailable === null || selectedAssetAvailable <= 0) {
      setMessage("No available balance is currently available for this asset.");
      return;
    }
    setAmount(String(selectedAssetAvailable));
    setMessage("");
  }

  function decimalToUnits(value, decimals) {
    const raw = String(value).trim();
    if (!/^\\d+(\\.\\d+)?$/.test(raw)) throw new Error("Invalid amount.");
    const [whole, fraction = ""] = raw.split(".");
    if (fraction.length > decimals) throw new Error("Amount has too many decimal places for this asset.");
    return BigInt(whole + fraction.padEnd(decimals, "0"));
  }

  async function broadcastExternalBitcoin({ transactionId, amount, destination }) {
    if (!window.unisat) throw new Error("No compatible Bitcoin external wallet is available. Install or open a wallet that exposes the UniSat provider.");
    const configResponse = await fetch(apiBaseUrl + "/api/v1/wallet/signing-config", { headers: { Authorization: "Bearer " + accessToken } });
    const config = await configResponse.json();
    if (!configResponse.ok || !config.bitcoin?.wallet_address) throw new Error("Production Bitcoin signing is not configured.");
    const accounts = await window.unisat.requestAccounts();
    const signer = accounts?.[0];
    if (!signer || signer.toLowerCase() !== config.bitcoin.wallet_address.toLowerCase()) {
      throw new Error("Connect the configured production Bitcoin wallet address before signing this transaction.");
    }
    if (window.unisat.switchNetwork) await window.unisat.switchNetwork("livenet");
    const satoshis = Number(decimalToUnits(amount, 8));
    if (!Number.isSafeInteger(satoshis) || satoshis <= 0) throw new Error("Bitcoin amount is outside the external wallet's safe signing range.");
    const txHash = await window.unisat.sendBitcoin(destination, satoshis);
    if (!txHash) throw new Error("External Bitcoin wallet did not return a transaction hash.");
    try {
      const settleResponse = await fetch(apiBaseUrl + "/api/v1/transactions/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ transaction_id: transactionId, tx_hash: txHash }),
      });
      const settleData = await settleResponse.json();
      if (!settleResponse.ok) throw new Error(settleData.detail || "Bitcoin broadcast verification failed.");
      return settleData;
    } catch (error) {
      throw Object.assign(new Error(error?.message || "Bitcoin broadcast returned a hash, but settlement verification could not be completed."), { broadcastTxHash: txHash });
    }
  }

  async function broadcastExternalEvm({ transactionId, endpoint, asset, amount, network, destination, sourceAddress }) {
    const expectedSigner = String(sourceAddress || "").toLowerCase();
    const providerCandidates = [
      okxProvider,
      window.binancew3w?.ethereum,
      ...(Array.isArray(window.ethereum?.providers) ? window.ethereum.providers : []),
      window.ethereum,
      window.okxwallet,
    ].filter((candidate, index, all) =>
      candidate &&
      typeof candidate.request === "function" &&
      all.indexOf(candidate) === index
    );
    let provider = null;
    for (const candidate of providerCandidates) {
      try {
        const accounts = await candidate.request({ method: "eth_accounts" });
        if (Array.isArray(accounts) && accounts.some(account =>
          String(account || "").toLowerCase() === expectedSigner
        )) {
          provider = candidate;
          break;
        }
      } catch {}
    }
    if (!provider) {
      for (const candidate of providerCandidates) {
        try {
          const accounts = await candidate.request({ method: "eth_requestAccounts" });
          if (Array.isArray(accounts) && accounts.some(account =>
            String(account || "").toLowerCase() === expectedSigner
          )) {
            provider = candidate;
            break;
          }
        } catch (error) {
          if (isUserRejectedError(error)) throw error;
        }
      }
    }
    if (!provider) {
      throw new Error("Connect the external source wallet that owns the selected attached address before signing. The OKX receiving address is not used as the source signer.");
    }
    const configResponse = await fetch(apiBaseUrl + "/api/v1/wallet/signing-config", { headers: { Authorization: "Bearer " + accessToken } });
    const config = await configResponse.json();
    if (!configResponse.ok) throw new Error(config.detail || "External wallet signing is not configured.");
    const networkConfig = config.networks?.[network];
    if (!networkConfig) throw new Error("Signing configuration for " + network + " is not available.");
    const expectedNetworkSigner = sourceAddress || networkConfig.wallet_address;
    if (!expectedNetworkSigner) throw new Error("Select a verified attached source address before signing.");
    const accounts = await provider.request({ method: "eth_accounts" });
    const signer = accounts?.find(account => String(account || "").toLowerCase() === expectedNetworkSigner.toLowerCase());
    if (!signer || signer.toLowerCase() !== expectedNetworkSigner.toLowerCase()) {
      throw new Error("Connect the selected verified source address before signing this transaction.");
    }
    let chainId = await provider.request({ method: "eth_chainId" });
    if (String(chainId).toLowerCase() !== String(networkConfig.chain_id).toLowerCase()) {
      try {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: networkConfig.chain_id }] });
      } catch (error) {
        if (Number(error?.code) === 4001) throw error;
        throw new Error("Switch the external wallet to the " + (network === "ethereum" ? "Ethereum Mainnet" : network === "sepolia" ? "Ethereum Sepolia testnet" : "BNB Chain") + ".");
      }
      chainId = await provider.request({ method: "eth_chainId" });
      if (String(chainId).toLowerCase() !== String(networkConfig.chain_id).toLowerCase()) {
        throw new Error("The connected wallet is not on the required network. No transaction was submitted.");
      }
    }

    const tx = { from: signer, to: destination };
    if (asset === "ETH" || asset === "BNB") {
      tx.value = "0x" + decimalToUnits(amount, 18).toString(16);
    } else if (asset === "USDT" || asset === "USDT-BNB" || asset === "BALMZ" || asset === "BALMZ-BNB" || asset === "BALMZ-SEP") {
      const isBalmz = asset === "BALMZ" || asset === "BALMZ-BNB" || asset === "BALMZ-SEP";
      const contract = isBalmz ? networkConfig.balmz_contract : networkConfig.usdt_contract;
      const configuredDecimals = isBalmz ? networkConfig.balmz_decimals : networkConfig.usdt_decimals;
      if (!contract || configuredDecimals == null) throw new Error(asset + " external signing is not configured for this network.");
      const decimals = Number(configuredDecimals);
      const units = decimalToUnits(amount, decimals);
      const cleanDestination = destination.replace(/^0x/, "").toLowerCase();
      if (!/^[0-9a-f]{40}$/.test(cleanDestination)) throw new Error("Invalid EVM destination address.");
      tx.to = contract;
      tx.data = "0xa9059cbb" + cleanDestination.padStart(64, "0") + units.toString(16).padStart(64, "0");
      tx.value = "0x0";
    } else {
      throw new Error("This asset is not available for live external EVM broadcast yet.");
    }

    const txHash = await provider.request({ method: "eth_sendTransaction", params: [tx] });
    if (!txHash) throw new Error("External wallet did not return a transaction hash.");

    try {
      const settleResponse = await fetch(apiBaseUrl + "/api/v1/transactions/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ transaction_id: transactionId, tx_hash: txHash }),
      });
      const settleData = await settleResponse.json();
      if (!settleResponse.ok) throw new Error(settleData.detail || "Broadcast was sent but verification failed.");
      return settleData;
    } catch (error) {
      throw Object.assign(new Error(error?.message || "Broadcast returned a hash, but settlement verification could not be completed."), { broadcastTxHash: txHash });
    }
  }

  function isUserRejectedError(error) {
    return Number(error?.code) === 4001 || /user rejected|user denied|rejected the request|denied the request/i.test(String(error?.message || ""));
  }

  async function cancelUnbroadcastTransaction(transactionId) {
    if (!transactionId) return false;
    try {
      const response = await fetch(apiBaseUrl + "/api/v1/transactions/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ transaction_id: transactionId }),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async function submit(endpoint) {
    setBusy(true); setMessage("");
    let transactionId = "";
    try {
      const parsedAmount = Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) throw new Error("Enter an amount greater than zero.");
      if (!destination.trim()) throw new Error("Enter a destination address.");
      const selectedAsset = assets.find(item => item.symbol === asset && item.network === network) || assets.find(item => item.symbol === asset);
      if (!selectedAsset) throw new Error("Select a supported wallet asset.");
      const rawAvailableBalance = selectedAsset.available_balance ?? selectedAsset.available ?? selectedAsset.balance;
      const availableBalance = rawAvailableBalance === null || rawAvailableBalance === undefined || rawAvailableBalance === ""
        ? NaN
        : Number(rawAvailableBalance);
      if (!Number.isFinite(availableBalance) || availableBalance < 0) {
        throw new Error(`The available ${asset} balance is unavailable. Refresh wallet data before submitting; no zero balance was assumed.`);
      }
      if (parsedAmount > availableBalance) throw new Error(`Amount exceeds the available ${asset} balance of ${number(availableBalance)}.`);

      const isLiveEvm = ["ethereum", "bnb", "sepolia"].includes(network) && ["ETH", "BNB", "USDT", "USDT-BNB", "BALMZ", "BALMZ-BNB", "BALMZ-SEP"].includes(asset);
      const isLiveBitcoin = network === "bitcoin" && asset === "BTC";
      if (endpoint.includes("/transfers") && !isLiveEvm && !isLiveBitcoin) {
        throw new Error(`Live ${network} transfers for ${asset} are not available yet. No transfer request was created and no funds were moved.`);
      }
      if (isLiveEvm && !(okxProvider || window.binancew3w?.ethereum || window.ethereum || window.okxwallet)) throw new Error("Open BALMZ AI in a compatible EVM wallet browser (such as Binance, OKX or MetaMask) before sending. No transaction will be recorded without an approved signer.");
      if (isLiveBitcoin && !window.unisat) throw new Error("Connect a compatible external Bitcoin wallet to send live BTC. No transaction will be recorded without a signer.");
      const evmNetwork = ["ethereum", "bnb", "sepolia"].includes(network);
      if (!selectedSourceAddress) throw new Error("Select an attached source address before submitting this transaction.");
      const selectedSource = withdrawalAddresses.find(item => item.network === network && String(item.address || "").toLowerCase() === selectedSourceAddress.toLowerCase());
      if (!selectedSource) throw new Error("The selected source address is not attached to the active wallet.");
      if (evmNetwork && selectedSource.ownership_verified !== true) throw new Error("Verify ownership of the selected EVM address before sending or withdrawing.");

      const requestKey = requestKeyRef.current || crypto.randomUUID();
      requestKeyRef.current = requestKey;
      const body = { idempotency_key: requestKey, asset, amount: parsedAmount, network, note: note || null, source_address: selectedSourceAddress };
      body[endpoint.includes("transfers") ? "recipient" : "destination"] = destination;
      const r = await fetch(apiBaseUrl + endpoint, { method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer "+accessToken}, body:JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok || data.status === "rejected") throw new Error(data.detail || data.reason || "Request failed");

      transactionId = data.transfer?.id || data.withdrawal?.id;
      if (isLiveEvm && transactionId) {
        const settlement = await broadcastExternalEvm({ transactionId, endpoint, asset, amount: parsedAmount, network, destination: destination.trim(), sourceAddress: selectedSourceAddress });
        setMessage(settlement.status === "broadcast_pending" ? "Live transaction broadcast. Waiting for blockchain confirmation." : "Live transaction verified and wallet accounting reconciled.");
      } else if (isLiveBitcoin && transactionId) {
        const settlement = await broadcastExternalBitcoin({ transactionId, amount: parsedAmount, destination: destination.trim() });
        setMessage(settlement.status === "broadcast_pending" ? "Live Bitcoin transaction broadcast. Waiting for confirmation." : "Live Bitcoin transaction verified and wallet accounting reconciled.");
      } else {
        setMessage("Request accepted: " + data.status.replace("_"," "));
      }
      setAmount(""); setDestination(""); setNote(""); requestKeyRef.current = "";
      if (onTransactionsUpdated) {
        const refresh = await fetch(apiBaseUrl + "/api/v1/wallet/refresh", { method:"POST", headers:{ Authorization:"Bearer "+accessToken } });
        const refreshed = await refresh.json();
        if (refresh.ok) {
          onTransactionsUpdated(refreshed.transactions || []);
          onWalletUpdated?.({ wallet: refreshed.wallet, assets: refreshed.assets || [], updates: refreshed.updates || [] });
        } else {
          const transactionResponse = await fetch(apiBaseUrl + "/api/v1/transactions", { headers: { Authorization:"Bearer "+accessToken } });
          if (transactionResponse.ok) {
            const transactionData = await transactionResponse.json();
            onTransactionsUpdated(transactionData.transactions || []);
          }
        }
      }
    } catch (e) {
      const rejected = isUserRejectedError(e);
      if (rejected && transactionId) {
        const cancelled = await cancelUnbroadcastTransaction(transactionId);
        requestKeyRef.current = "";
        setMessage(cancelled
          ? "External wallet signing was cancelled. The pending reservation was released; no blockchain transaction was broadcast."
          : "External wallet signing was cancelled. The request could not be auto-cancelled; verify the pending request before retrying.");
      } else if (e?.broadcastTxHash) {
        setMessage("The external wallet returned transaction hash " + e.broadcastTxHash + ", so the broadcast may have succeeded. Blockchain verification is not complete; the reservation remains pending and was not cancelled. Do not send again until this hash is checked. " + (e.message || ""));
        if (onTransactionsUpdated) {
          try {
            const response = await fetch(apiBaseUrl + "/api/v1/transactions", { headers: { Authorization: "Bearer " + accessToken } });
            if (response.ok) {
              const data = await response.json();
              onTransactionsUpdated(data.transactions || []);
            }
          } catch {}
        }
      } else {
        setMessage(e.message || "Transaction request failed.");
      }
    } finally { setBusy(false); }
  }


  if (active === "Return to OKX") return <MainnetReturnCenter
    assets={assets}
    accessToken={accessToken}
    apiBaseUrl={apiBaseUrl}
    sourceAddresses={withdrawalAddresses}
    wallet={wallet}
    setActive={setActive}
    onEvmProviderConnected={(provider, connection) => {
      setOkxProvider(provider);
      setOkxAccount(connection.address);
      setOkxChainId(connection.chainId);
      persistExternalConnection({
        ...connection,
        provider: "okx",
        label: "OKX Wallet · " + (connection.network === "ethereum" ? "Ethereum Mainnet" : "BNB Chain Mainnet"),
        connectedAt: new Date().toISOString(),
      });
    }}
    onPrepareTransfer={({ asset: nextAsset, network: nextNetwork, destination: nextDestination, sourceAddress }) => {
      setAsset(nextAsset);
      setNetwork(nextNetwork);
      setAmount("");
      setDestination(nextDestination);
      setNote("Owner-approved return to connected OKX wallet");
      setSelectedSourceAddress(sourceAddress);
      setMessage("");
      setActive("Send");
    }}
  />;

  if (active === "BALMZ AI") return <BalmzAI wallet={wallet} assets={assets} activity={activity} accessToken={accessToken} apiBaseUrl={apiBaseUrl} setActive={setActive} />;
  if (active === "Activity Trace") return <ActivityTrace accessToken={accessToken} apiBaseUrl={apiBaseUrl} activeWalletId={activeWalletId} setActive={setActive} />;
  if (active === "WizzU Helper") return <WalletWizard accessToken={accessToken} apiBaseUrl={apiBaseUrl} wallet={wallet} assets={assets} setActive={setActive} />;
  if (active === "Receipts & Issues") return <ReceiptCenter accessToken={accessToken} apiBaseUrl={apiBaseUrl} wallet={wallet} setActive={setActive} />;

  if (active === "Wallet Safety") return <WalletSafetyLayer />;
  if (active === "OKX Wallet Inspector") return <OKXWalletInspector accessToken={accessToken} apiBaseUrl={apiBaseUrl} />;
  if (active === "Token Interaction Audit") return <TokenInteractionAudit accessToken={accessToken} apiBaseUrl={apiBaseUrl} />;
  if (active === "Token Mining") return <FreeBalmzMining accessToken={accessToken} apiBaseUrl={apiBaseUrl} />;

  if (active === "BALMZ Presale") {
    const solUsd = Number(marketPrices?.SOL?.usd);
    const hasSolQuote = Number.isFinite(solUsd) && solUsd > 0;
    const presaleReadiness = presaleStatus?.readiness || {};
    const presalePriceUsd = Number(presaleStatus?.presale_price_usd ?? 12);
    const receiverBalanceSol = presaleStatus?.presale_receiving_balance_sol;
    const receiverBalanceLabel = receiverBalanceSol === null || receiverBalanceSol === undefined
      ? "Unavailable"
      : Number(receiverBalanceSol).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 9 }) + " SOL";
    const budgetUsd = Number(presaleBudgetUsd);
    const validBudget = Number.isFinite(budgetUsd) && budgetUsd >= presalePriceUsd;
    const estimatedTokenCount = validBudget ? budgetUsd / presalePriceUsd : null;
    // Show a live SOL equivalent only as a non-binding estimate; it is not a locked payment quote.
    const estimatedSolAmount = hasSolQuote && validBudget ? budgetUsd / solUsd : null;
    const formatTokenCount = value => value === null ? "—" : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    const formatSolAmount = value => value === null ? "Unavailable" : value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 6 }) + " SOL";
    const readinessState = ready => ready ? "verified" : "pending";
    const readinessLabel = ready => ready ? "Verified" : "Pending";
    return <section className="content feature-content balmz-presale-page">
      <div className="page-heading">
        <div><p className="eyebrow">WORLD WALLET AI · TOKEN OFFERING</p><h1>BALMZ-SOL Presale</h1><p className="muted">Exchange-style presale overview · production controls are still being verified.</p></div>
        <div className="presale-heading-actions"><span className="presale-status-pill"><i /> Planning · not live</span><button type="button" className="presale-refresh-button" disabled={presaleStatusBusy} onClick={async () => { setPresaleStatusBusy(true); setPresaleStatusError(""); try { const response = await fetch(apiBaseUrl + "/api/v1/balmz/presale/status", { cache: "no-store", headers: { Authorization: "Bearer " + accessToken } }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || "Could not refresh BALMZ presale status."); setPresaleStatus(data); setPresaleStatusCheckedAt(new Date().toISOString()); setMessage("Presale readiness refreshed from the backend."); } catch (error) { setPresaleStatusError(error.message || "Could not refresh BALMZ presale status."); } finally { setPresaleStatusBusy(false); } }}>{presaleStatusBusy ? "Checking…" : "↻ Refresh checks"}</button>{presaleStatusCheckedAt && <small className="presale-last-checked">Last checked {new Date(presaleStatusCheckedAt).toLocaleTimeString()}</small>}</div>
      </div>

      <article className="panel presale-hero">
        <div className="presale-hero-main">
          <div className="presale-hero-copy">
            <div className="presale-token-heading">
              <img src={BALMZ_LOGO_URL} alt="BALMZ token logo" onError={event => { event.currentTarget.style.display = "none"; }} />
              <div><span className="feature-kicker">WORLD WALLET AI TOKEN</span><h2>BALMZ-SOL</h2><p>Solana Mainnet · production token not yet verified</p></div>
            </div>
            <p className="presale-description">Founder-defined plan: a $12 USD presale price, with a separate launch target of 1 BALMZ-SOL = 1 SOL. No sale is open and this page does not request or submit payments.</p>
            <div className="presale-price-grid">
              <div className="presale-price-card"><span>PLANNED PRESALE PRICE</span><strong>$12.00</strong><small>Per BALMZ-SOL token · USD reference</small></div>
              <div className="presale-price-card"><span>LAUNCH PRICE TARGET</span><strong>1 : 1 SOL</strong><small>Target only; market price is not guaranteed</small></div>
            </div>
          </div>
        </div>

        <aside className="presale-order-card" aria-label="Presale estimate only">
          <div className="presale-order-top"><span>ESTIMATE PRESALE ALLOCATION</span><span className="presale-order-badge">NOT LIVE</span></div>
          <div className="presale-order-rate">$12.00 <small>/ BALMZ-SOL</small></div>
          <label className="presale-estimate-label" htmlFor="presale-budget-usd">Contribution estimate (USD)
            <div className="presale-estimate-input"><span>$</span><input id="presale-budget-usd" type="number" min={presalePriceUsd} step="1" inputMode="decimal" value={presaleBudgetUsd} onChange={event => setPresaleBudgetUsd(event.target.value)} aria-describedby="presale-estimate-note" /></div>
          </label>
          <div className="presale-estimate-result"><span>Estimated token amount</span><strong>{formatTokenCount(estimatedTokenCount)}</strong></div>
          <div className="presale-estimate-result presale-estimate-sol-result"><span>Indicative SOL equivalent</span><strong>{formatSolAmount(estimatedSolAmount)}</strong></div>
          {!validBudget && <p className="presale-estimate-validation" role="status">Enter at least $12 to view a non-binding estimate.</p>}
          {!hasSolQuote && <p className="presale-estimate-validation" role="status">SOL equivalent is unavailable until a verified SOL/USD market quote is returned.</p>}
          <button className="primary presale-disabled-cta" type="button" disabled aria-disabled="true">Presale not open</button>
          <p className="presale-order-note" id="presale-estimate-note">Planning estimate only. The SOL equivalent can change with the market and excludes network fees or slippage. No wallet is connected, no transaction is created, and payment acceptance remains disabled.</p>
        </aside>
      </article>

      <article className="panel action-panel presale-interest-panel">
        <div className="panel-head"><div><h2>Register for BALMZ presale updates</h2><span>Early-access requests are saved to your signed-in wallet account.</span></div><span className="mining-interest-badge">FREE TO REGISTER</span></div>
        {presaleInterestLoading && <div className="feature-loading" role="status">Checking your registration…</div>}
        {presaleInterestError && <div className="feature-error" role="alert">{presaleInterestError}</div>}
        {presaleInterest ? <div className="mining-registered" role="status"><span className="mining-registered-icon">✓</span><div><b>Your presale interest is registered</b><p>Your request is saved in Request Center for this wallet. This does not reserve tokens or guarantee an allocation.</p><small>Request status: {presaleInterest.status || "open"} · Registered {presaleInterest.created_at ? new Date(presaleInterest.created_at).toLocaleString() : "successfully"}</small></div><button className="secondary" onClick={() => setActive("Request Center")}>View request →</button></div> : <>
          {presaleInterestMessage && <div className="feature-success" role="status">{presaleInterestMessage}</div>}
          <p>Register to receive official sale-opening notices and verified payment instructions. This is not an order, payment, token reservation or investment commitment.</p>
          <button className="primary feature-submit" disabled={presaleInterestBusy || presaleInterestLoading || Boolean(presaleInterestError)} onClick={async () => {
            setPresaleInterestBusy(true); setPresaleInterestMessage(""); setPresaleInterestError("");
            try {
              const response = await fetch(apiBaseUrl + "/api/v1/request-center", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
                body: JSON.stringify({
                  kind: "other",
                  title: "BALMZ Presale early access",
                  details: "I would like official BALMZ presale opening updates, verified production mint and treasury details, sale terms, supported payment networks and settlement instructions. I understand the presale is not open and this request does not reserve tokens or authorize payment."
                })
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.detail || "Presale interest could not be registered.");
              setPresaleInterest(data.request || { kind: "other", title: "BALMZ Presale early access", status: "open" });
              setPresaleInterestMessage("Your presale update request was saved successfully.");
            } catch (error) {
              setPresaleInterestError(error.message || "Presale interest could not be registered.");
            } finally { setPresaleInterestBusy(false); }
          }}>{presaleInterestBusy ? "Registering…" : "Register for presale updates →"}</button>
        </>}
        <p className="security-note">No deposit, wallet signature, token approval or private key is required. Presale payment acceptance remains disabled until production mint, treasury ownership and settlement verification are complete.</p>
      </article>

      <div className="presale-metrics-grid">
        <article className="panel presale-metric"><span className="feature-kicker">SOL MARKET REFERENCE</span><strong>{hasSolQuote ? "$" + solUsd.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 4}) : "Unavailable"}</strong><small>{hasSolQuote ? "Live SOL USD quote from the market feed; not a BALMZ price." : "A verified SOL USD quote is not currently available."}</small></article>
        <article className="panel presale-metric"><span className="feature-kicker">PRESALE STATUS</span><strong>{presaleStatus?.stage === "planning" ? "Not open" : "Checking status"}</strong><small>{presaleStatus?.payment_acceptance_enabled ? "Payment acceptance is enabled." : "Payment acceptance is disabled."}</small></article>
        <article className="panel presale-metric"><span className="feature-kicker">PLANNED TOKEN SUPPLY</span><strong>{Number(presaleStatus?.solana_mainnet_allocation ?? presaleStatus?.target_supply ?? 10_000_000_000).toLocaleString("en-US")}</strong><small>Founder target · not proof of a deployed Mainnet supply.</small></article>
        <article className="panel presale-metric"><span className="feature-kicker">INITIAL PRESALE TRANCHE</span><strong>{Number(presaleStatus?.initial_presale_tranche ?? 1_000_000_000).toLocaleString("en-US")}</strong><small>Included within the 10 billion Solana allocation; not additional supply.</small></article>
        <article className="panel presale-metric"><span className="feature-kicker">GLOBAL BALMZ MAXIMUM</span><strong>{Number(presaleStatus?.global_max_supply ?? 31_000_000_000).toLocaleString("en-US")}</strong><small>Across Ethereum, BNB Chain, Solana and the approved reserve allocation.</small></article>
        <article className="panel presale-metric"><span className="feature-kicker">PRODUCTION MINT</span><strong>{presaleStatus?.production_mint || "Not configured"}</strong><small>Production mint must be verified independently; Devnet is test-only.</small></article>
        <article className="panel presale-metric presale-treasury-metric">
          <span className="feature-kicker">MAINNET TREASURY BALANCE</span>
          <strong>{receiverBalanceLabel}</strong>
          <small>{presaleStatus?.readiness?.receiving_address_mainnet_verified ? (presaleStatus?.readiness?.receiving_address_account_exists ? (presaleStatus?.readiness?.receiving_address_has_positive_sol_balance ? "Account exists on Mainnet with a positive SOL balance." : "Account exists on Mainnet, but its SOL balance is zero.") : "No on-chain account exists for this address yet.") : "Not verified against Solana Mainnet yet."}</small>
          {presaleStatus?.presale_receiving_address ? <div className="presale-treasury-actions">
            <code>{presaleStatus.presale_receiving_address.slice(0, 8)}…{presaleStatus.presale_receiving_address.slice(-6)}</code>
            <button type="button" className="text-btn" onClick={async () => { try { await navigator.clipboard.writeText(presaleStatus.presale_receiving_address); setMessage("Mainnet treasury address copied."); } catch { setMessage("Clipboard unavailable. Select the treasury address in Network and transaction scope to copy it manually."); } }}>Copy address</button>
          </div> : <small>No treasury address configured.</small>}
        </article>
      </div>

      <article className="panel presale-readiness-panel">
        <div className="panel-head"><div><h2>Launch readiness</h2><span>All critical controls must be verified before accepting funds.</span></div><span className="presale-status-pill"><i /> Payments disabled</span></div>
        {presaleStatusError && <div className="feature-error" role="status">{presaleStatusError}</div>}
        <div className="presale-check-list">
          <div><span className={"presale-check " + readinessState(presaleReadiness.production_mint_verified)}>{presaleReadiness.production_mint_verified ? "✓" : "1"}</span><div><b>Deploy and verify the production mint</b><small>Use a separate Solana Mainnet mint and confirm the account belongs to the SPL Token program. Never use the Devnet mint as a presale asset.</small></div><em>{readinessLabel(presaleReadiness.production_mint_verified)}</em></div>
          <div><span className={"presale-check " + readinessState(presaleReadiness.supply_matches_target && presaleReadiness.mint_authority_revoked)}>{presaleReadiness.supply_matches_target && presaleReadiness.mint_authority_revoked ? "✓" : "2"}</span><div><b>Confirm supply and mint authority</b><small>Verify the 1 billion supply policy at 9 decimals and revoke mint authority if the production supply is intended to be fixed.</small></div><em>{readinessLabel(presaleReadiness.supply_matches_target && presaleReadiness.mint_authority_revoked)}</em></div>
          <div><span className={"presale-check " + readinessState(presaleReadiness.receiving_address_configured && presaleReadiness.receiving_address_mainnet_verified && presaleReadiness.receiving_address_account_exists && presaleReadiness.receiving_address_has_positive_sol_balance && presaleReadiness.payment_verification_implemented)}>{presaleReadiness.receiving_address_configured && presaleReadiness.receiving_address_mainnet_verified && presaleReadiness.receiving_address_account_exists && presaleReadiness.receiving_address_has_positive_sol_balance && presaleReadiness.payment_verification_implemented ? "✓" : "3"}</span><div><b>Verify the treasury address and settlement service</b><small>Check the configured address and SOL balance on Mainnet, independently verify wallet control, and reject wrong destinations or duplicate finalized signatures before settlement.</small></div><em>{readinessLabel(presaleReadiness.receiving_address_configured && presaleReadiness.receiving_address_mainnet_verified && presaleReadiness.receiving_address_account_exists && presaleReadiness.receiving_address_has_positive_sol_balance && presaleReadiness.payment_verification_implemented)}</em></div>
          <div><span className={"presale-check " + readinessState(presaleReadiness.liquidity_mechanism_configured)}>{presaleReadiness.liquidity_mechanism_configured ? "✓" : "4"}</span><div><b>Define launch liquidity and price mechanics</b><small>A 1 SOL price target is not automatically enforced by token metadata; it requires a disclosed and funded pricing/liquidity mechanism.</small></div><em>{readinessLabel(presaleReadiness.liquidity_mechanism_configured)}</em></div>
          <div><span className={"presale-check " + readinessState(presaleReadiness.regression_suite_verified)}>{presaleReadiness.regression_suite_verified ? "✓" : "5"}</span><div><b>Pass backend and frontend regression tests</b><small>Cover wrong cluster, wrong destination, duplicate signatures, insufficient payment, wrong mint, and production/testnet isolation.</small></div><em>{readinessLabel(presaleReadiness.regression_suite_verified)}</em></div>
        </div>
        {presaleStatus?.warnings?.map((warning, index) => <div className="security-note" key={index}>Readiness warning: {warning}</div>)}
        <div className="presale-warning"><b>Do not send funds.</b> {presaleStatus?.notice || "Presale payments are disabled until production checks and settlement are complete."}</div>
      </article>

      <article className="panel action-panel presale-delivery-panel">
        <div className="panel-head">
          <div><h2>Your BALMZ-SOL allocation and delivery</h2><span>Private to your signed-in wallet · read-only account status</span></div>
          <button type="button" className="secondary" disabled={presaleDeliveryBusy} onClick={async () => {
            setPresaleDeliveryBusy(true); setPresaleDeliveryError("");
            try {
              const headers = await walletAuthHeaders(accessToken);
              const response = await fetch(apiBaseUrl + "/api/v1/balmz/presale/delivery-status", { cache: "no-store", headers });
              const data = await response.json();
              if (!response.ok) throw new Error(data.detail || "Could not load your BALMZ-SOL delivery status.");
              setPresaleDelivery(data);
            } catch (error) {
              setPresaleDeliveryError(error.message || "Could not load your BALMZ-SOL delivery status.");
            } finally { setPresaleDeliveryBusy(false); }
          }}>{presaleDeliveryBusy ? "Loading…" : "↻ Refresh my allocation"}</button>
        </div>
        {presaleDeliveryError && <div className="feature-error" role="alert">{presaleDeliveryError}</div>}
        {!presaleDelivery && !presaleDeliveryBusy && !presaleDeliveryError && <div className="live-chart-empty">Refresh to check whether this wallet has any settled BALMZ-SOL allocations. No payment or token transaction is started.</div>}
        {presaleDelivery && <>
          <div className="presale-estimate-result"><span>Recorded allocations</span><strong>{Number(presaleDelivery.allocation_count || 0).toLocaleString("en-US")}</strong></div>
          {presaleDelivery.allocations?.length ? <div className="tool-list">{presaleDelivery.allocations.map(item => <div className="tool-row" key={item.allocation_id}>
            <div><b>{formatTokenAmountExact(item.token_amount)} BALMZ-SOL</b><small>Allocation recorded {item.allocated_at ? new Date(item.allocated_at).toLocaleString() : "—"}</small><small>Payment signature: {item.payment_signature ? item.payment_signature.slice(0, 10) + "…" + item.payment_signature.slice(-8) : "Unavailable"}</small></div>
            <div className="presale-treasury-actions">
              <select
                aria-label={"Choose a verified Solana Mainnet recipient for allocation " + item.allocation_id}
                value={presaleRecipientSelections[item.allocation_id] || ""}
                onChange={event => setPresaleRecipientSelections(current => ({ ...current, [item.allocation_id]: event.target.value }))}
              >
                <option value="">Select recipient wallet</option>
                {(presaleDelivery.recipient?.verified_mainnet_addresses || []).map(address => <option key={address} value={address}>{address.slice(0, 8)}…{address.slice(-6)}</option>)}
              </select>
              <button type="button" className="secondary" disabled={Boolean(presalePrepareBusy) || !presaleRecipientSelections[item.allocation_id]} onClick={async () => {
                setPresalePrepareBusy(item.allocation_id); setPresalePrepareNotice(""); setPresaleDeliveryError("");
                try {
                  const headers = await walletAuthHeaders(accessToken, { "Content-Type": "application/json" });
                  const response = await fetch(apiBaseUrl + "/api/v1/balmz/presale/delivery/prepare", {
                    method: "POST", headers,
                    body: JSON.stringify({ allocation_id: item.allocation_id, recipient_address: presaleRecipientSelections[item.allocation_id] }),
                  });
                  const data = await response.json();
                  if (!response.ok) throw new Error(data.detail || "Could not prepare the unsigned token-delivery preview.");
                  setPresalePrepareNotice("Unsigned delivery preview " + data.delivery_id + " created for " + data.amount_tokens + " BALMZ-SOL. No tokens were signed or transferred. Admin review is next.");
                  const refreshHeaders = await walletAuthHeaders(accessToken);
                  const refreshResponse = await fetch(apiBaseUrl + "/api/v1/balmz/presale/delivery-status", { cache: "no-store", headers: refreshHeaders });
                  const refreshData = await refreshResponse.json();
                  if (refreshResponse.ok) setPresaleDelivery(refreshData);
                } catch (error) {
                  setPresaleDeliveryError(error.message || "Could not prepare the delivery preview.");
                } finally { setPresalePrepareBusy(""); }
              }}>{presalePrepareBusy === item.allocation_id ? "Preparing…" : "Prepare delivery preview"}</button>
            </div>
            <strong>{item.delivery_state || "allocated_delivery_pending"}</strong>
          </div>)}</div> : <div className="live-chart-empty">No settled BALMZ-SOL allocations are recorded for this wallet.</div>}
          {presalePrepareNotice && <div className="security-note" role="status">{presalePrepareNotice}</div>}
          <div className="security-note"><b>Recipient wallet:</b> {presaleDelivery.recipient?.verified_mainnet_addresses?.length ? presaleDelivery.recipient.verified_mainnet_addresses.join(" · ") : "No fresh, verified Solana Mainnet recipient address is available."}</div>
          <div className="security-note">Recipient selection is always required; no address is automatically selected. Ownership proof freshness: {presaleDelivery.recipient_ownership_proof_freshness_days || 30} days.</div>
          <div className="presale-warning">A database allocation is not an on-chain token balance. Token delivery is disabled; this page does not prepare, sign, broadcast, or transfer tokens.</div>
        </>}
      </article>

      <BalmzDeliveryAdminPanel accessToken={accessToken} apiBaseUrl={apiBaseUrl} />
      <BalmzBnbMainnetDeployPanel accessToken={accessToken} apiBaseUrl={apiBaseUrl} />
      <BalmzMainnetMintAdminPanel accessToken={accessToken} apiBaseUrl={apiBaseUrl} />

      <article className="panel presale-scope-panel">
        <div className="panel-head"><div><h2>Network and transaction scope</h2><span>Production activity and test evidence remain isolated.</span></div></div>
        <div className="presale-scope-grid">
          <div><span className="scope-dot scope-test" /><b>Solana Devnet</b><small>Testing only · excluded from production reserves and presale settlement</small><code>{presaleStatus?.devnet_mint || "Devnet mint not loaded"}</code><a href={"https://explorer.solana.com/address/" + (presaleStatus?.devnet_mint || "HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF") + "?cluster=devnet"} target="_blank" rel="noopener noreferrer">Open Devnet explorer ↗</a></div>
          <div><span className="scope-dot scope-production" /><b>Solana Mainnet</b><small>Production · no presale transaction accepted</small><code>{presaleStatus?.production_mint || "Production mint not configured"}</code><span className="muted">Treasury address: {presaleStatus?.presale_receiving_address || "Not configured"}</span><span className="muted">Finalized Mainnet SOL balance: {receiverBalanceLabel}</span><span className="muted">Account check: {presaleStatus?.readiness?.receiving_address_mainnet_verified ? (presaleStatus?.readiness?.receiving_address_account_exists ? "Account exists on Mainnet" : "Account not found on Mainnet") : "Not verified"}</span>{presaleStatus?.presale_receiving_address && <a href={"https://explorer.solana.com/address/" + encodeURIComponent(presaleStatus.presale_receiving_address)} target="_blank" rel="noopener noreferrer">Open treasury address on Mainnet explorer ↗</a>}<span className="muted">Mainnet signatures must be independently verified before settlement.</span></div>
        </div>
        <p className="presale-disclaimer">Transaction history is evidence of activity, not proof of reserves or a guarantee of token value. SOL's market quote is displayed only as a reference; it is not applied to BALMZ balances.</p>
      </article>
    </section>;
  }

  if (active === "Proof of Reserves") {
    const loadProof = async () => {
      setToolBusy(true); setMessage(""); setProofData(null);
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/wallet/proof-of-reserves", { headers: { Authorization: "Bearer " + accessToken } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to read on-chain reserves.");
        // The SOL quote is a visual benchmark only; it is never applied to BALMZ
        // balances or included in production reserve figures.
        let solReferenceUsd = null;
        try {
          const marketResponse = await fetch(apiBaseUrl + "/api/v1/prices/market", { cache: "no-store" });
          if (marketResponse.ok) {
            const marketData = await marketResponse.json();
            const quote = Number(marketData?.prices?.SOL?.usd);
            if (Number.isFinite(quote) && quote > 0) solReferenceUsd = quote;
          }
        } catch {
          // A market-data outage must not discard the independently loaded chain snapshot.
        }
        setProofData({ ...data, sol_reference_usd: solReferenceUsd });
        setMessage(data.warnings?.length ? "Snapshot loaded with warnings; review unavailable networks." : "On-chain snapshot refreshed.");
      } catch (error) { setMessage(error.message || "Reserve snapshot unavailable."); }
      finally { setToolBusy(false); }
    };
    const createdContracts = (() => { try { const value = JSON.parse(localStorage.getItem("world_wallet_deployed_contracts_v1") || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } })();
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">TRANSPARENCY</p><h1>Proof of Reserves</h1><p className="muted">Read-only balances from public blockchain addresses connected to your wallet.</p></div><button className="secondary" onClick={loadProof} disabled={toolBusy}>{toolBusy ? "Checking chains…" : "↻ Refresh snapshot"}</button></div>
      {message && <div className={/unavailable|failed|unable|not configured/i.test(message) ? "feature-error" : "feature-success"}>{message}</div>}
      <article className="panel action-panel">
        <div className="tool-status"><span className="status-dot"></span><b>{proofData ? (proofData.status === "partial" ? "Partial on-chain snapshot" : "On-chain snapshot") : "Not yet checked"}</b></div>
        <p className="muted">{proofData?.scope || "Connected addresses only. Load a snapshot to read confirmed Bitcoin and latest EVM balances."}</p>
        {proofData?.as_of && <div className="security-note">Snapshot time: {new Date(proofData.as_of).toLocaleString()}</div>}
        {proofData?.reserves?.length ? <div className="tool-list">{proofData.reserves.map((item,index)=><div className="tool-row" key={item.network+item.address+item.asset+index}><div><b>{item.asset} · {item.network.toUpperCase()}</b><small>{item.block_number == null ? "Confirmed chain data" : "Block "+Number(item.block_number).toLocaleString()}</small><small>{item.source}</small></div><code>{item.address}</code><strong>{item.balance == null ? "Unavailable" : number(item.balance)+" "+item.asset}</strong></div>)}</div> : <div className="live-chart-empty">No verified reserve rows loaded. Connect and ownership-verify a public address under Wallets, then refresh.</div>}
        {proofData?.catalog_assets?.length ? <div className="panel action-panel">
          <div className="panel-head"><div><h2>Complete asset coverage</h2><span>Every listed asset is shown, including unsupported or unconfigured assets.</span></div><b>{proofData.catalog_assets.filter(item => item.verified).length}/{proofData.catalog_assets.length} verified</b></div>
          <div className="tool-list">{proofData.catalog_assets.map((item,index)=><div className="tool-row" key={item.asset+":"+item.network+":"+index}>
            <div style={{minWidth:0}}><b>{item.asset} · {item.network}</b><small>{item.status.replaceAll("_"," ")}</small><small>{item.contract_addresses?.length ? "Contract: "+item.contract_addresses.join(", ") : "No verified contract address recorded"}</small></div>
            <strong>{item.verified ? "On-chain verified" : "Not verified"}</strong>
          </div>)}</div>
        </div> : null}
        {proofData?.smart_contracts?.length ? <div className="panel action-panel">
          <div className="panel-head"><div><h2>Attached smart contracts</h2><span>Registered token contracts associated with supported networks.</span></div><b>{proofData.smart_contracts.length} records</b></div>
          <div className="tool-list">{proofData.smart_contracts.map((item,index)=><div className="tool-row" key={item.network+":"+item.contract_address+":"+index}>
            <div style={{minWidth:0}}><b>{item.symbol} · {item.network}</b><small>{item.registry_status} · {item.decimals == null ? "decimals unavailable" : item.decimals+" decimals"}</small></div>
            <code>{item.contract_address}</code><strong>{item.verified ? "Verified registry" : "Pending / unverified"}</strong>
          </div>)}</div>
        </div> : null}
        {proofData?.address_inventory?.length ? <div className="security-note">Attached address inventory: {proofData.address_inventory.length} addresses · {proofData.unverified_addresses?.length || 0} need ownership verification. Only ownership-verified addresses contribute to reserve totals.</div> : null}
        <div className="panel action-panel">
          <p className="feature-kicker">LIABILITY RECONCILIATION · WALLET LEDGER</p>
          <h2>Recorded wallet liabilities</h2>
          <p className="muted">These are internal balances recorded for this authenticated wallet only. Reserved amounts are included in total balances and shown separately; they are not added twice.</p>
          {proofData?.wallet_liabilities_included ? (proofData.wallet_liabilities?.length ? <div className="tool-list">{proofData.wallet_liabilities.map((item,index)=><div className="tool-row" key={item.asset+":"+index}><div><b>{item.asset}</b><small>{item.name} · {item.source}</small><small>Reserved: {item.reserved_balance} · Available: {item.available_balance}</small></div><strong>{item.total_balance} {item.asset}</strong></div>)}</div> : <div className="live-chart-empty">No internal asset-ledger liabilities are recorded for this wallet.</div>) : <div className="feature-error">Wallet liability ledger could not be read. No liability total is being claimed.</div>}
          <div className="security-note">Platform-wide liabilities are not included. This page does not yet calculate a platform reserve-coverage ratio because platform treasury addresses and complete cross-wallet liability evidence are not configured here. This wallet-level inventory is not an audit or solvency attestation.</div>
        </div>
        <div className="panel action-panel">
          <p className="feature-kicker">TRANSACTION HISTORY · EVIDENCE REVIEW</p>
          <h2>History reconciliation</h2>
          <p className="muted">Transaction history supports review of reserve movements, but incoming/outgoing totals are not current reserves. Each record must be checked against its network explorer; saved history alone is not an audit or proof of ownership.</p>
          {historyError && <div role="status" className="feature-error">{historyError} <button type="button" className="secondary" onClick={() => loadTransactionHistory({ offset: 0, append: false })} disabled={historyBusy}>Retry history</button></div>}
          {historyBusy && historyTransactions.length === 0 ? <div className="live-chart-empty">Loading transaction evidence…</div> : historyTransactions.length ? <div className="tool-list">
            {historyTransactions.slice(0, 10).map((item, index) => {
              const explorer = transactionExplorerUrl(item);
              const status = String(item.status || "recorded").toLowerCase();
              const hasHash = Boolean(String(item.tx_hash || item.transaction_hash || "").trim());
              const isTestnet = isTestnetNetwork(item.network, item.asset || item.symbol);
              return <div className="tool-row" key={item.tx_hash || item.id || index}>
                <div><b>{item.asset || item.symbol || "Asset"} · {item.type || "transaction"}</b><small>{item.time || "Time unavailable"} · {item.network || "Network unavailable"}</small><small>Recorded status: {status} · {Number(item.confirmations || 0)} confirmations reported</small><small>{hasHash && explorer ? "Public explorer reference available; verify the record there." : "Missing transaction hash or supported explorer link; manual verification needed."}{isTestnet ? " Testnet record; excluded from production reserves." : ""}</small></div>
                <strong>{item.amount == null ? "Amount unavailable" : String(item.amount) + " " + (item.asset || item.symbol || "")}</strong>
                {hasHash && explorer ? <a href={explorer} target="_blank" rel="noreferrer">Verify on explorer ↗</a> : <span className="neutral">Evidence incomplete</span>}
              </div>;
            })}
          </div> : <div className="live-chart-empty">No saved transaction records were returned. Refresh history or check whether this network has a supported history importer.</div>}
          {historyPagination.has_more && <div className="transaction-filter-bar"><span>Showing the latest 10 of {historyPagination.total} saved records.</span><button type="button" className="secondary" onClick={() => setActive("Transactions")}>Review full history →</button></div>}
          {!historyPagination.has_more && historyTransactions.length > 0 && <div className="transaction-filter-bar"><span>{historyTransactions.length} saved record(s) loaded.</span><button type="button" className="secondary" onClick={() => setActive("Transactions")}>Open transaction history →</button></div>}
          {historyTransactions.some(item => !String(item.tx_hash || item.transaction_hash || "").trim() || !transactionExplorerUrl(item)) && <div className="security-note">Suggestion: review records marked “Evidence incomplete,” confirm the correct network, and run a fresh history sync. Do not count unsupported or unverified records as reserve evidence.</div>}
          {historyTransactions.some(item => ["pending", "unconfirmed", "failed", "reorged"].includes(String(item.status || "").toLowerCase())) && <div className="security-note">Suggestion: inspect pending, failed, or reorged entries separately. Do not treat them as settled reserve movements until the chain status is verified.</div>}
        </div>
        {proofData?.testnet_assets?.length ? <div className="panel action-panel">
          <p className="feature-kicker">TESTNET HOLDINGS · NOT PRODUCTION RESERVES</p>
          <h2>Solana Devnet assets</h2>
          <p className="muted">These test-network balances are shown separately from production reserve figures.</p>
          <div className="tool-list">{proofData.testnet_assets.map((item,index)=><div className="tool-row" key={item.network+item.address+item.asset+index}><div><b>{item.asset} · SOLANA DEVNET</b><small>{item.source}</small>{item.contract_address && <small>Mint: {item.contract_address}</small>}</div><code>{item.address}</code><strong>{item.balance == null ? "Unavailable" : number(item.balance)+" "+item.asset}</strong></div>)}</div>
        </div> : null}
        {proofData?.token_supplies?.length ? <div className="panel action-panel">
          <p className="feature-kicker">ON-CHAIN TOKEN SUPPLY · TESTNET</p>
          <h2>BALMZ total minted supply</h2>
          <p className="muted">Read directly from the Solana Devnet mint. Total supply is not the same as the amount held by this wallet. SOL reference price: {proofData?.sol_reference_usd > 0 ? "$" + Number(proofData.sol_reference_usd).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Unavailable"}. This is a SOL market benchmark only, not a BALMZ price, and it is excluded from reserve valuation.</p>
          <div className="tool-list">{proofData.token_supplies.map(item=><div className="tool-row" key={item.mint_address}><div><b>{item.symbol} total supply</b><small>{item.source} · {item.decimals} decimals</small><small>Mint: {item.mint_address}</small></div><strong>{item.total_supply == null ? "Unavailable" : number(item.total_supply)+" "+item.symbol}</strong><a href={"https://explorer.solana.com/address/"+encodeURIComponent(item.mint_address)+"?cluster=devnet"} target="_blank" rel="noreferrer">Verify mint ↗</a></div>)}</div>
        </div> : null}
        {proofData?.warnings?.map((warning,index)=><div className="security-note" key={index}>Warning: {warning}</div>)}
        <div className="panel action-panel">
          <p className="feature-kicker">DEPLOYED TOKEN CONTRACT REGISTER · READ ONLY</p>
          <h2>World Wallet AI created contracts</h2>
          <p className="muted">Read-only records saved in this browser. A listed contract is not itself proof of reserves or an audit.</p>
          {createdContracts.length ? <div className="tool-list">{createdContracts.map((item,index)=><div className="tool-row" key={item.address + item.network + index}>
            <div><b>{item.name} ({item.symbol})</b><small>{item.network === "sepolia" ? "Ethereum Sepolia" : item.network === "ethereum" ? "Ethereum Mainnet" : item.network} · {item.status || "local record"}</small><small>Supply: {item.supply} · Decimals: {item.decimals}</small><small>Transaction: {item.txHash || "Not recorded"}</small></div>
            <code>{item.address}</code>
            <strong><a href={item.explorerUrl} target="_blank" rel="noreferrer">View on explorer ↗</a></strong>
          </div>)}</div> : <div className="live-chart-empty">No locally recorded contracts. Create and deploy a contract from Contract Generator first.</div>}
        </div>
        <div className="security-note">Important: this is not an audited proof of reserves. It shows on-chain assets at connected addresses only; it does not verify ownership, platform-wide customer liabilities, off-chain assets, or solvency. Sepolia test funds are excluded.</div>
        {proofData && <button className="secondary" onClick={async()=>{try{if(!navigator.clipboard?.writeText)throw new Error("Clipboard unavailable");await navigator.clipboard.writeText(JSON.stringify(proofData,null,2));setMessage("Proof-of-reserves snapshot copied.");}catch{setMessage("Clipboard unavailable. You can review the snapshot values above.");}}}>Copy snapshot data</button>}
      </article>
    </section>;
  }

  if (active === "Sepolia Converter") {
    const inspectSepolia = async () => {
      if (!destination.trim()) { setMessage("Enter a public Sepolia address first."); return; }
      setToolBusy(true); setMessage(""); setChainResult(null);
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/tools/address-balance", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
          body: JSON.stringify({ address: destination.trim(), network: "sepolia" }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Sepolia lookup failed.");
        setChainResult(data);
        setMessage("Sepolia balance loaded from the test network.");
      } catch (error) { setMessage(error.message || "Sepolia lookup failed."); }
      finally { setToolBusy(false); }
    };
    const testAmount = Number(amount);
    const hypotheticalUsd = chainResult?.mainnet_eth_usd_price != null && Number.isFinite(testAmount) && testAmount >= 0 ? testAmount * Number(chainResult.mainnet_eth_usd_price) : null;
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">TESTNET TOOLS</p><h1>Sepolia Converter</h1><p className="muted">Inspect Sepolia ETH and calculate a hypothetical mainnet-price reference.</p></div><button className="secondary" onClick={()=>setActive("Wallets")}>Attach address →</button></div>
      <div className="security-note">Sepolia ETH is testnet-only. It cannot be converted into real ETH or cash by changing an address. Any USD figure is only a reference based on the ETH mainnet market price.</div>
      <article className="panel action-panel">
        <label>Sepolia public address<input value={destination} onChange={e=>{setDestination(e.target.value);setChainResult(null);setMessage("");}} placeholder="0x…"/></label>
        {message && <div className={/failed|unable|invalid|enter|check/i.test(message)?"feature-error":"feature-success"}>{message}</div>}
        <button className="primary feature-submit" disabled={toolBusy||!destination.trim()} onClick={inspectSepolia}>{toolBusy?"Reading Sepolia…":"Read Sepolia balance →"}</button>
        {chainResult && <div className="feature-summary">
          <span className="feature-kicker">LIVE TESTNET BALANCE</span>
          <div className="hero-balance">{number(chainResult.on_chain_balance)} <small>Sepolia ETH</small></div>
          <div className="security-note">Block {chainResult.block_number == null ? "unavailable" : Number(chainResult.block_number).toLocaleString()} · {chainResult.address}</div>
          {chainResult.mainnet_eth_usd_price != null && <div className="security-note">Mainnet ETH reference price: {money(chainResult.mainnet_eth_usd_price)} per ETH. This does not give testnet ETH real-world value.</div>}
          <label>Amount of Sepolia ETH to compare<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.5"/></label>
          <div className="hero-balance">{hypotheticalUsd == null ? "—" : money(hypotheticalUsd)} <small>hypothetical USD reference</small></div>
          <div className="security-note">No bridge, swap, or real-coin redemption is performed by this tool.</div>
        </div>}
      </article>
    </section>;
  }

  if (active === "API Keys") {
    const checkProviderKey = async () => {
      setApiKeyBalanceBusy(true); setApiKeyBalanceMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/api-request/key-balance", { headers: { Authorization: "Bearer " + accessToken } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "CoinGecko key status request failed.");
        setApiKeyBalance(data);
        setApiKeyBalanceMessage("CoinGecko key status loaded from the backend.");
      } catch (error) { setApiKeyBalance(null); setApiKeyBalanceMessage(error.message || "CoinGecko key status is unavailable."); }
      finally { setApiKeyBalanceBusy(false); }
    };
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">PROVIDER CONFIGURATION</p><h1>CoinGecko API</h1><p className="muted">Market-price integration status and secure API-key setup.</p></div><button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button></div>
      <article className="panel action-panel ww-api-key-manager">
        <div className="panel-head"><div><h2>Your World Wallet API keys</h2><span>Create keys for your own API integrations</span></div><button className="secondary" disabled={userApiKeysBusy} onClick={async()=>{setUserApiKeysBusy(true);setUserApiKeyMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/api-keys",{headers:{Authorization:"Bearer "+accessToken}});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to load keys.");setUserApiKeys(d.keys||[]);setUserApiKeyMessage("API key list refreshed.");}catch(e){setUserApiKeyMessage(e.message||"Unable to load keys.");}finally{setUserApiKeysBusy(false);}}}>↻ Refresh</button></div>
        <p className="muted">Keys are stored as one-way hashes on the server. A newly created key is shown only once; copy it immediately and keep it private.</p>
        <div className="ww-api-key-create"><label>Key name<input value={userApiKeyName} maxLength={80} onChange={e=>setUserApiKeyName(e.target.value)} placeholder="My integration"/></label><button className="primary" disabled={userApiKeysBusy||!userApiKeyName.trim()} onClick={async()=>{setUserApiKeysBusy(true);setUserApiKeyMessage("");setCreatedUserApiKey("");try{const r=await fetch(apiBaseUrl+"/api/v1/api-keys",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({name:userApiKeyName.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Could not create API key.");setCreatedUserApiKey(d.api_key||"");setUserApiKeyMessage("API key created. Copy it now; it will not be shown again.");const list=await fetch(apiBaseUrl+"/api/v1/api-keys",{headers:{Authorization:"Bearer "+accessToken}});const listData=await list.json();if(list.ok)setUserApiKeys(listData.keys||[]);}catch(e){setUserApiKeyMessage(e.message||"Could not create API key.");}finally{setUserApiKeysBusy(false);}}}>{userApiKeysBusy?"Working…":"＋ Create API key"}</button></div>
        <details className="ww-api-import"><summary>Add existing World Wallet API key</summary><p className="muted">Import an existing <code>wwai_…</code> key so it appears in this account's key list. Only its hash is stored.</p><label>Existing API key<input type="password" autoComplete="off" value={existingUserApiKey} onChange={e=>setExistingUserApiKey(e.target.value)} placeholder="wwai_…"/></label><button className="secondary" disabled={userApiKeysBusy||!existingUserApiKey.trim()} onClick={async()=>{setUserApiKeysBusy(true);setUserApiKeyMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/api-keys/import",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({name:userApiKeyName.trim()||"Imported API key",api_key:existingUserApiKey.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Could not import API key.");setExistingUserApiKey("");setUserApiKeyMessage(d.message||"Existing API key imported.");const list=await fetch(apiBaseUrl+"/api/v1/api-keys",{headers:{Authorization:"Bearer "+accessToken}});const listData=await list.json();if(list.ok)setUserApiKeys(listData.keys||[]);}catch(e){setUserApiKeyMessage(e.message||"Could not import API key.");}finally{setUserApiKeysBusy(false);}}}>Import existing key</button></details>
        {createdUserApiKey&&<div className="ww-api-key-once"><b>Copy your new key now</b><code>{createdUserApiKey}</code><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(createdUserApiKey);setUserApiKeyMessage("API key copied to clipboard.");}catch{setUserApiKeyMessage("Clipboard unavailable. Select and copy the key manually.");}}}>Copy key</button><small>For security, this raw key is held in the current page only and is not saved in browser storage.</small></div>}
        {userApiKeyMessage&&<div className={/could not|unable|failed|unavailable|requires/i.test(userApiKeyMessage)?"feature-error":"feature-success"} role="status">{userApiKeyMessage}</div>}
        <div className="ww-api-key-list">{userApiKeys.length?userApiKeys.map(key=><div className="ww-api-key-row" key={key.id}><div><b>{key.name}</b><small>{key.prefix}•••••• • Created {key.created_at?new Date(key.created_at).toLocaleDateString():"date unavailable"}</small><small>{key.revoked?"Revoked":key.last_used_at?"Last used "+new Date(key.last_used_at).toLocaleString():"Not used yet"}</small></div><span className={key.revoked?"ww-key-revoked":"ww-key-active"}>{key.revoked?"Revoked":"Active"}</span>{key.revoked?<button className="secondary" disabled={userApiKeysBusy} onClick={async()=>{setUserApiKeysBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/api-keys/activate",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({key_id:key.id})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to reactivate key.");setUserApiKeys(items=>items.map(item=>item.id===key.id?{...item,revoked:false}:item));setUserApiKeyMessage("API key reactivated.");}catch(e){setUserApiKeyMessage(e.message||"Unable to reactivate key.");}finally{setUserApiKeysBusy(false);}}}>Reactivate</button>:<button className="secondary" disabled={userApiKeysBusy} onClick={async()=>{if(!window.confirm("Revoke this API key? Any integration using it will stop authenticating."))return;setUserApiKeysBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/api-keys/revoke",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({key_id:key.id})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to revoke key.");setUserApiKeys(items=>items.map(item=>item.id===key.id?{...item,revoked:true}:item));setUserApiKeyMessage("API key revoked.");}catch(e){setUserApiKeyMessage(e.message||"Unable to revoke key.");}finally{setUserApiKeysBusy(false);}}}>Revoke</button>}</div>):<div className="live-chart-empty">No API keys created yet. Create one above to start.</div>}</div>
        <div className="security-note">These keys authenticate requests to World Wallet AI's API using the Bearer token header. Do not place keys in public repositories or frontend source code. Revoked keys stop working immediately.</div>
      </article>
      <article className="panel action-panel ww-api-key-manager">
        <div className="panel-head"><div><h2>CoinGecko provider keys</h2><span>Add multiple provider keys, then activate the one the wallet should use.</span></div></div>
        <p className="muted">Provider keys are encrypted on the backend. Only the configured administrator can manage them. Never paste a private key, wallet seed phrase, or World Wallet API token here.</p>
        <div className="feature-grid">
          <label>Key name<input value={coingeckoKeyName} maxLength={80} onChange={e=>setCoingeckoKeyName(e.target.value)} placeholder="CoinGecko Demo"/></label>
          <label>CoinGecko plan<select value={coingeckoBaseUrl} onChange={e=>setCoingeckoBaseUrl(e.target.value)}><option value="https://api.coingecko.com/api/v3">Demo API</option><option value="https://pro-api.coingecko.com/api/v3">Pro API</option></select></label>
        </div>
        <label>CoinGecko API key<input type="password" autoComplete="new-password" value={coingeckoKeyValue} onChange={e=>setCoingeckoKeyValue(e.target.value)} placeholder="Paste your CoinGecko API key" /></label>
        <button className="primary feature-submit" disabled={coingeckoKeyBusy||!coingeckoKeyName.trim()||!coingeckoKeyValue.trim()} onClick={async()=>{setCoingeckoKeyBusy(true);setCoingeckoKeyMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/coingecko-keys",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({name:coingeckoKeyName.trim(),api_key:coingeckoKeyValue.trim(),base_url:coingeckoBaseUrl})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Could not save CoinGecko key.");setCoingeckoKeyValue("");setCoingeckoKeyMessage(d.message||"CoinGecko key saved and activated.");const list=await fetch(apiBaseUrl+"/api/v1/coingecko-keys",{headers:{Authorization:"Bearer "+accessToken}});const ld=await list.json();if(list.ok)setCoingeckoKeys(ld.keys||[]);}catch(e){setCoingeckoKeyMessage(e.message||"Could not save CoinGecko key.");}finally{setCoingeckoKeyBusy(false);}}}>{coingeckoKeyBusy?"Saving securely…":"＋ Add and activate CoinGecko key"}</button>
        {coingeckoKeyMessage&&<div className={/failed|unable|not configured|only the configured|requires|set WORLD|unavailable|could not/i.test(coingeckoKeyMessage)?"feature-error":"feature-success"} role="status">{coingeckoKeyMessage}</div>}
        <div className="ww-api-key-list">{coingeckoKeys.length?coingeckoKeys.map(key=><div className="ww-api-key-row" key={key.id}><div><b>{key.name}</b><small>{key.prefix}•••• • {key.base_url.includes("pro-api")?"CoinGecko Pro":"CoinGecko Demo"}</small><small>{key.revoked?"Revoked":key.active?"Active for wallet":"Saved, not active"}{key.created_at?" • "+new Date(key.created_at).toLocaleDateString():""}</small></div><span className={key.revoked?"ww-key-revoked":key.active?"ww-key-active":"ww-key-revoked"}>{key.revoked?"Revoked":key.active?"Active":"Inactive"}</span>{(!key.active||key.revoked)&&<button className="secondary" disabled={coingeckoKeyBusy} onClick={async()=>{setCoingeckoKeyBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/coingecko-keys/activate",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({key_id:key.id})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to activate CoinGecko key.");const list=await fetch(apiBaseUrl+"/api/v1/coingecko-keys",{headers:{Authorization:"Bearer "+accessToken}});const ld=await list.json();if(list.ok)setCoingeckoKeys(ld.keys||[]);setCoingeckoKeyMessage("CoinGecko key activated.");}catch(e){setCoingeckoKeyMessage(e.message||"Unable to activate CoinGecko key.");}finally{setCoingeckoKeyBusy(false);}}}>Activate</button>}{!key.revoked&&<button className="secondary" disabled={coingeckoKeyBusy} onClick={async()=>{if(!window.confirm("Revoke this CoinGecko key? The wallet will stop using it."))return;setCoingeckoKeyBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/coingecko-keys/revoke",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({key_id:key.id})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to revoke CoinGecko key.");const list=await fetch(apiBaseUrl+"/api/v1/coingecko-keys",{headers:{Authorization:"Bearer "+accessToken}});const ld=await list.json();if(list.ok)setCoingeckoKeys(ld.keys||[]);setCoingeckoKeyMessage("CoinGecko key revoked.");}catch(e){setCoingeckoKeyMessage(e.message||"Unable to revoke CoinGecko key.");}finally{setCoingeckoKeyBusy(false);}}}>Revoke</button>}</div>):<div className="live-chart-empty">No CoinGecko provider keys saved yet.</div>}</div>
        <div className="security-note">Setup requirement: the backend must have WORLD_WALLET_SECRET_ENCRYPTION_KEY set, and WORLD_WALLET_COINGECKO_ADMIN_EMAIL set to your signed-in admin email (or use the existing configured Gemini/GitHub admin email). These settings are never shown in the wallet.</div>
      </article>
      <article className="panel action-panel"><h2>API connection status</h2><p>World Wallet AI fetches market prices through its backend. Wallet-managed CoinGecko keys are encrypted in the backend database and never returned to the browser after saving.</p>
        <div className="security-note">Required backend variable: <code>COINGECKO_API_KEY</code>. For a Demo key use <code>https://api.coingecko.com/api/v3</code>; for a Pro key set <code>COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3</code>. The backend sends the key in the provider request header.</div>
        <div className="feature-grid"><div className="stat-card"><span>Market data endpoint</span><strong>/api/v1/prices/market</strong></div><div className="stat-card"><span>Refresh interval</span><strong>60 seconds</strong></div><div className="stat-card"><span>Secret storage</span><strong>Encrypted backend</strong></div></div>
        <button className="primary feature-submit" onClick={checkProviderKey} disabled={apiKeyBalanceBusy}>{apiKeyBalanceBusy ? "Checking provider…" : "Check configured CoinGecko key →"}</button>
        {apiKeyBalanceMessage && <div className={apiKeyBalance ? "feature-success" : "feature-error"}>{apiKeyBalanceMessage}</div>}
        {apiKeyBalance && <div className="feature-grid"><div className="stat-card"><span>Plan</span><strong>{apiKeyBalance.plan || "Not reported"}</strong></div><div className="stat-card"><span>Monthly calls used</span><strong>{apiKeyBalance.current_total_monthly_calls == null ? "Unavailable" : Number(apiKeyBalance.current_total_monthly_calls).toLocaleString()}</strong></div><div className="stat-card"><span>Monthly calls remaining</span><strong>{apiKeyBalance.current_remaining_monthly_calls == null ? "Unavailable" : Number(apiKeyBalance.current_remaining_monthly_calls).toLocaleString()}</strong></div><div className="stat-card"><span>Rate limit</span><strong>{apiKeyBalance.rate_limit_request_per_minute == null ? "Unavailable" : Number(apiKeyBalance.rate_limit_request_per_minute).toLocaleString() + " req/min"}</strong></div></div>}
        <div className="security-note">Use the CoinGecko provider keys card above to add, activate, or revoke keys from the wallet. If no wallet-managed key is active, the backend can still use the legacy <code>COINGECKO_API_KEY</code> and <code>COINGECKO_API_BASE_URL</code> Render environment settings. Never send your provider key in chat or commit it to source code.</div>
        <div className="ct-links"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Get a CoinGecko API key ↗</a><a href="https://docs.coingecko.com/" target="_blank" rel="noreferrer">CoinGecko API documentation ↗</a></div>
      </article>
    </section>;
  }

  if (active === "API Request") {
    const checkApiKeyBalance = async () => {
      setApiKeyBalanceBusy(true);
      setApiKeyBalanceMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/api-request/key-balance", {
          headers: { Authorization: "Bearer " + accessToken },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to check API key balance.");
        setApiKeyBalance(data);
        setApiKeyBalanceMessage("API key usage refreshed from the provider.");
      } catch (error) {
        setApiKeyBalance(null);
        setApiKeyBalanceMessage(error.message || "Unable to check API key balance.");
      } finally {
        setApiKeyBalanceBusy(false);
      }
    };

    const requestApiBalance = async () => {
      const evmAddress = destination.trim();
      if (!/^0x[a-fA-F0-9]{40}$/.test(evmAddress)) {
        setMessage("Enter a valid EVM address (0x followed by 40 hexadecimal characters).");
        setChainResult(null);
        return;
      }
      setToolBusy(true);
      setMessage("");
      setChainResult(null);
      const networksToCheck = [
        { network: "ethereum", label: "Ethereum", symbol: "ETH" },
        { network: "bnb", label: "BNB Chain", symbol: "BNB" },
        { network: "sepolia", label: "Sepolia testnet", symbol: "ETH" },
      ];
      try {
        const results = await Promise.all(networksToCheck.map(async item => {
          try {
            const response = await fetch(apiBaseUrl + "/api/v1/tools/address-balance", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
              body: JSON.stringify({ address: evmAddress, network: item.network }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || item.label + " balance lookup failed.");
            return { ...item, ok: true, data };
          } catch (error) {
            return { ...item, ok: false, error: error.message || "Balance lookup unavailable." };
          }
        }));
        setChainResult({ apiBalanceResults: results, apiAddress: evmAddress, apiBalanceCheckedAt: new Date().toISOString() });
        const successes = results.filter(item => item.ok).length;
        setMessage(successes === results.length
          ? "API balance check completed for Ethereum, BNB Chain, and Sepolia."
          : successes
            ? "Balance results loaded where RPC access is available. Unavailable networks are marked below."
            : "No network balance was returned. Check the API/RPC configuration and try again.");
      } finally {
        setToolBusy(false);
      }
    };
    const apiBalanceResults = chainResult?.apiBalanceResults || [];
    return <section className="content feature-content">
      <div className="page-heading">
        <div><p className="eyebrow">DEVELOPER TOOLS</p><h1>API Request</h1><p className="muted">Request live EVM token and available-balance data using only a public EVM address.</p></div>
        <button className="secondary" onClick={() => setActive("API Keys")}>API Keys →</button>
      </div>
      <div className="security-note">Enter only a public 0x address. No private key, seed phrase, API secret, network selection, or transaction signing is needed. The API checks Ethereum, BNB Chain, and Sepolia independently; unavailable RPC networks are reported rather than guessed.</div>
      <article className="panel action-panel">
        <div className="panel-head"><div><p className="feature-kicker">API KEY BALANCE</p><h2>Provider API balance</h2><span>Check the server-configured CoinGecko key without exposing the secret in the browser.</span></div><button className="secondary" disabled={apiKeyBalanceBusy} onClick={checkApiKeyBalance}>{apiKeyBalanceBusy ? "Checking…" : "↻ Check API Balance"}</button></div>
        {apiKeyBalanceMessage && <div className={apiKeyBalance ? "feature-success" : "feature-error"}>{apiKeyBalanceMessage}</div>}
        {apiKeyBalance ? <div className="feature-grid">
          <div className="stat-card"><span>Monthly credits remaining</span><strong>{apiKeyBalance.current_remaining_monthly_calls == null ? "Unavailable" : Number(apiKeyBalance.current_remaining_monthly_calls).toLocaleString()}</strong></div>
          <div className="stat-card"><span>Monthly credits used</span><strong>{apiKeyBalance.current_total_monthly_calls == null ? "Unavailable" : Number(apiKeyBalance.current_total_monthly_calls).toLocaleString()}</strong></div>
          <div className="stat-card"><span>Monthly credit allowance</span><strong>{apiKeyBalance.monthly_call_credit == null ? "Unavailable" : Number(apiKeyBalance.monthly_call_credit).toLocaleString()}</strong></div>
          <div className="stat-card"><span>Rate limit</span><strong>{apiKeyBalance.rate_limit_request_per_minute == null ? "Unavailable" : Number(apiKeyBalance.rate_limit_request_per_minute).toLocaleString() + " req/min"}</strong></div>
          <div className="tool-row"><div><b>API plan</b><small>Provider-reported plan</small></div><strong>{apiKeyBalance.plan || "Not reported"}</strong></div>
        </div> : <div className="live-chart-empty">Tap “Check API Balance” to retrieve current API-key usage. This requires a valid CoinGecko API key configured on the backend.</div>}
        <div className="security-note">This is API-provider usage/remaining call credits, not a cryptocurrency wallet balance. The secret key stays on the server.</div>
      </article>

      <article className="panel action-panel">
        <p className="feature-kicker">ADDRESS-ONLY BALANCE REQUEST</p>
        <h2>Check API Balance</h2>
        <label>EVM public address<input value={destination} onChange={e => setDestination(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false}/></label>
        {message && <div className={/no network|invalid|failed|unavailable|enter a valid/i.test(message) ? "feature-error" : "feature-success"}>{message}</div>}
        <button className="primary feature-submit" disabled={toolBusy || !destination.trim()} onClick={requestApiBalance}>{toolBusy ? "Checking live balances…" : "Check API Balance →"}</button>
      </article>
      {apiBalanceResults.length > 0 && <article className="panel action-panel">
        <div className="panel-head"><div><p className="feature-kicker">API BALANCE</p><h2>Available balance results</h2><span>Address: <code>{chainResult.apiAddress}</code></span></div><small>{new Date(chainResult.apiBalanceCheckedAt).toLocaleString()}</small></div>
        {apiBalanceResults.map(result => <div className="api-balance-network" key={result.network}>
          <div className="panel-head"><div><b>{result.label}</b><small>{result.ok ? (result.data.block_number == null ? "Live API result" : "Block " + Number(result.data.block_number).toLocaleString()) : "Balance unavailable"}</small></div><strong className={result.ok ? "positive" : "negative"}>{result.ok ? number(result.data.available_balance ?? result.data.on_chain_balance) + " " + result.symbol : "Unavailable"}</strong></div>
          {result.ok ? <>
            <div className="tool-row"><div><b>Native available balance</b><small>{result.data.balance_basis}</small></div><strong>{number(result.data.available_balance ?? result.data.on_chain_balance)} {result.data.native_symbol || result.symbol}</strong></div>
            {result.data.tokens?.length ? result.data.tokens.map(token => <div className="tool-row" key={token.contract_address}><div><b>{token.symbol}</b><small>{token.name} · token balance</small></div><code>{token.contract_address}</code><strong>{token.available_balance == null ? "Unavailable" : number(token.available_balance) + " " + token.symbol}</strong></div>) : <div className="security-note">No configured ERC-20 token balances were returned for this network.</div>}
            {result.network === "sepolia" && <div className="security-note">Sepolia is a testnet. Test ETH and test tokens have no redeemable real-world value.</div>}
          </> : <div className="feature-error">{result.error}</div>}
        </div>)}
        <div className="security-note">These are read-only on-chain balances returned by the API, not an API-provider billing credit balance. Available balance is based on the current chain response; fees, locks, and protocol-specific restrictions may still apply.</div>
      </article>}
    </section>;
  }

  if (active === "Address Converter") {
    const inspectAddress = async () => {
      if (!destination.trim()) { setMessage("Enter the input address."); return; }
      setToolBusy(true); setMessage(""); setChainResult(null);
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/tools/address-balance", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
          body: JSON.stringify({ address: destination.trim(), network, compare_address: note.trim() || null }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Address lookup failed.");
        setChainResult(data);
        setMessage("Live blockchain address lookup completed.");
      } catch (error) { setMessage(error.message || "Address lookup failed."); }
      finally { setToolBusy(false); }
    };
    const loadWalletProfiles = async () => {
      setToolBusy(true); setMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/wallets", { headers: { Authorization: "Bearer " + accessToken } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load wallet profiles.");
        setWalletProfiles(data.wallets || []);
        setTargetWalletId(data.active_wallet_id || data.wallets?.[0]?.id || "");
        setMessage("Wallet profiles loaded. Choose where to attach the public address.");
      } catch (error) { setMessage(error.message || "Unable to load wallet profiles."); }
      finally { setToolBusy(false); }
    };
    const attachAddress = async (value, label) => {
      if (!targetWalletId) { setMessage("Load wallet profiles and select a target wallet first."); return; }
      if (!value.trim()) { setMessage("Enter or inspect an address first."); return; }
      setToolBusy(true); setMessage("");
      try {
        const existingResponse = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(targetWalletId) + "/addresses", { headers: { Authorization: "Bearer " + accessToken } });
        const existingData = await existingResponse.json();
        if (!existingResponse.ok) throw new Error(existingData.detail || "Unable to inspect the selected wallet.");
        const existingAddress = (existingData.addresses || []).find(item => item.network === network && item.address.toLowerCase() === value.trim().toLowerCase());
        if (existingAddress) {
          setMessage("This exact address is already attached to the selected wallet. Other addresses on the same network remain saved.");
          return;
        }
        const response = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(targetWalletId) + "/addresses", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
          body: JSON.stringify({ network, address: value.trim(), label }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to attach address.");
        if (["ethereum","bnb","sepolia"].includes(network) && wcProvider && wcAccount.toLowerCase() === value.trim().toLowerCase()) {
          const challengeResponse = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(targetWalletId) + "/addresses/challenge", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
            body: JSON.stringify({ network, address: value.trim(), label }),
          });
          const challenge = await challengeResponse.json();
          if (!challengeResponse.ok) throw new Error(challenge.detail || "Could not create ownership challenge.");
          const messageHex = "0x" + Array.from(new TextEncoder().encode(challenge.message), byte => byte.toString(16).padStart(2, "0")).join("");
          const signature = await wcProvider.request({ method: "personal_sign", params: [messageHex, value.trim()] });
          const verifyResponse = await fetch(apiBaseUrl + "/api/v1/wallets/" + encodeURIComponent(targetWalletId) + "/addresses/verify", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
            body: JSON.stringify({ challenge_id: challenge.challenge_id, signature }),
          });
          const verified = await verifyResponse.json();
          if (!verifyResponse.ok) throw new Error(verified.detail || "Address signature verification failed.");
          setMessage("Address attached and ownership signature verified. No transaction was sent.");
        } else {
          setMessage("Address attached without replacing any other address. It is not yet ownership-verified. Connect the matching EVM wallet with Wallet Connect and attach again to sign a one-time verification message.");
        }
      } catch (error) { setMessage(error.message || "Unable to attach address."); }
      finally { setToolBusy(false); }
    };
    const renderAddress = (item,label) => <article className="panel action-panel" key={label}>
      <span className="feature-kicker">{label}</span><h2>{item.address}</h2>
      <div className="security-note">Input / tracked address: <code>{item.address}</code></div>
      <div className="feature-kicker">LIVE ON-CHAIN / AVAILABLE BALANCE</div>
      <div className="hero-balance">{number(item.on_chain_balance)} <small>{item.native_symbol}</small></div>
      <div className="security-note">Network: {item.network} · block {item.block_number == null ? "confirmed explorer data" : Number(item.block_number).toLocaleString()}</div>
      <div className="security-note">{item.balance_basis}</div>
      {item.tokens?.length ? <div className="tool-list">{item.tokens.map(token=><div className="tool-row" key={token.contract_address}><div><b>{token.symbol}</b><small>{token.name}</small></div><code>{token.contract_address}</code><strong>{token.on_chain_balance == null ? "Unavailable" : number(token.on_chain_balance)+" "+token.symbol}</strong></div>)}</div> : null}
    </article>;
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">BLOCKCHAIN TOOLS</p><h1>Address Converter</h1><p className="muted">Compare real on-chain balances for two addresses on the same network.</p></div><button className="secondary" onClick={()=>setActive("Wallets")}>Wallet management →</button></div>
      <div className="security-note">This tool reads addresses; it does not move or duplicate assets. A balance shown for one address remains there until a real signed transaction transfers funds.</div>
      <article className="panel action-panel">
        <label>Network<select value={network} onChange={e=>setNetwork(e.target.value)}><option value="ethereum">Ethereum mainnet</option><option value="bnb">BNB Chain</option><option value="bitcoin">Bitcoin</option><option value="sepolia">Sepolia testnet</option></select></label>
        <label>Input address<input value={destination} onChange={e=>setDestination(e.target.value)} placeholder={network==="bitcoin"?"bc1…":"0x…"}/></label>
        <label>Compare with another address (optional)<input value={note} onChange={e=>setNote(e.target.value)} placeholder={network==="bitcoin"?"Second BTC address":"Second 0x address"}/></label>
        <div className="feature-grid">
          <label>Attach input address to wallet<select value={targetWalletId} onChange={e=>setTargetWalletId(e.target.value)}><option value="">Select wallet profile</option>{walletProfiles.map(item=><option key={item.id} value={item.id}>{item.name}{item.active?" • Active":""}</option>)}</select></label>
          <div className="page-actions"><button className="secondary" disabled={toolBusy} onClick={loadWalletProfiles}>Load wallet profiles</button><button className="secondary" disabled={toolBusy||!targetWalletId||!destination.trim()} onClick={()=>attachAddress(destination,"address converter")}>Attach input address</button></div>
        </div>
        {note.trim() && <button className="secondary" disabled={toolBusy||!targetWalletId} onClick={()=>attachAddress(note,"comparison address")}>Attach comparison address too</button>}
        {message && <div className={/failed|unable|invalid|enter|unsupported/i.test(message)?"feature-error":"feature-success"}>{message}</div>}
        <button className="primary feature-submit" disabled={toolBusy||!destination.trim()} onClick={inspectAddress}>{toolBusy?"Reading blockchain…":"Convert / compare addresses →"}</button>
      </article>
      {chainResult && <div className="feature-grid">{renderAddress(chainResult,"INPUT ADDRESS")}{chainResult.comparison ? renderAddress(chainResult.comparison,"COMPARISON ADDRESS") : <article className="panel action-panel"><h2>No comparison address</h2><p className="muted">Only the input address was checked. Enter a second address to compare its actual on-chain balance.</p></article>}</div>}
    </section>;
  }

  if (active === "Contract Converter") {
    const contractNetwork = ["ethereum", "bnb", "sepolia"].includes(network) ? network : "ethereum";
    const inspectContract = async () => {
      setToolBusy(true); setMessage(""); setChainResult(null);
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/contracts/inspect", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
          body: JSON.stringify({ address: destination.trim(), network: contractNetwork }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Contract inspection failed.");
        setChainResult(data);
        setMessage(data.is_contract ? "Contract found; available metadata loaded." : "No deployed contract bytecode found at that address.");
      } catch (error) { setMessage(error.message || "Contract inspection failed."); }
      finally { setToolBusy(false); }
    };
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">SMART CONTRACT TOOLS</p><h1>Contract Converter</h1><p className="muted">Inspect a contract address and resolve token metadata where supported.</p></div><button className="secondary" onClick={()=>setActive("Verify Contract")}>Verify bytecode →</button></div>
      <article className="panel action-panel">
        <label>Network<select value={contractNetwork} onChange={e=>{setContractNetwork(e.target.value);setChainResult(null);setMessage("");}}><option value="ethereum">Ethereum mainnet</option><option value="bnb">BNB Chain</option><option value="sepolia">Sepolia testnet</option></select></label>
        <label>Contract address<input value={destination} onChange={e=>setDestination(e.target.value)} placeholder="0x…"/></label>
        {message && <div className={/failed|unable|invalid|no deployed/i.test(message)?"feature-error":"feature-success"}>{message}</div>}
        <button className="primary feature-submit" disabled={toolBusy||destination.trim().length!==42} onClick={inspectContract}>{toolBusy?"Inspecting contract…":"Resolve contract →"}</button>
        {chainResult && <div className="feature-summary">
          <div className="tool-status"><span className="status-dot"></span><b>{chainResult.is_contract ? "Deployed contract" : "No contract bytecode"}</b></div>
          <div className="tool-row"><div><b>Network</b></div><strong>{chainResult.network}</strong></div>
          <div className="tool-row"><div><b>Contract address</b></div><code>{chainResult.address}</code><button className="secondary" onClick={async()=>{try{if(!navigator.clipboard?.writeText)throw new Error("Clipboard unavailable");await navigator.clipboard.writeText(chainResult.address);setMessage("Contract address copied.");}catch{setMessage("Clipboard unavailable. Select the contract address and copy it manually.");}}}>Copy</button></div>
          <div className="tool-row"><div><b>Token name</b></div><strong>{chainResult.name || "Not exposed"}</strong></div>
          <div className="tool-row"><div><b>Symbol</b></div><strong>{chainResult.symbol || "Not exposed"}</strong></div>
          <div className="tool-row"><div><b>Decimals</b></div><strong>{chainResult.decimals ?? "Not exposed"}</strong></div>
          <div className="security-note">{chainResult.note}</div>
          <div className="security-note">A contract address is not convertible into a normal wallet address. Metadata is optional and untrusted until independently reviewed.</div>
        </div>}
      </article>
    </section>;
  }

  if (active === "API Integrations") return <CoinMarketCapIntegration accessToken={accessToken} apiBaseUrl={apiBaseUrl} setActive={setActive} />;
  if (active === "Contract Generator" || active === "Verify Contract") return <ContractTools active={active} setActive={setActive} />;

  if (active === "Wallets") return <WalletManager accessToken={accessToken} apiBaseUrl={apiBaseUrl} setActive={setActive} onSelectAsset={(symbol) => { setSelectedCoin?.(symbol); setActive("Dashboard"); }} onTransactionsUpdated={onTransactionsUpdated} onWalletUpdated={onWalletUpdated} externalProvider={okxProvider} externalAccount={okxAccount} externalChainId={okxChainId} accountUserId={accountUserId} />;

  if (active === "Send" || active === "Withdraw") {
    const send = active === "Send";
    const networkOptions = networksForAsset(asset);
    const binanceDepositTargets = send
      ? withdrawalAddresses.filter(item =>
          /^Binance Wallet(?:\s|$)/i.test(String(item.label || "")) &&
          ["ethereum", "bnb"].includes(String(item.network || "")) &&
          networkOptions.some(option => option.value === item.network)
        )
      : [];
    const availableForAsset = selectedAssetAvailable;
    const selectedPrice = Number(selectedWalletAsset?.price_usd ?? (Number(selectedWalletAsset?.balance) > 0 ? Number(selectedWalletAsset?.value_usd || 0) / Number(selectedWalletAsset.balance) : 0));
    const amountUsd = selectedPrice > 0 && Number(amount) > 0 ? Number(amount) * selectedPrice : null;
    const destinationLooksValid = validateTransferDestination(network, destination);
    return <section className="content feature-content wallet-action-page">
      <div className="page-heading">
        <div><p className="eyebrow">WALLET / TRANSFER</p><h1>{active === "Withdraw" ? "Withdraw assets" : "Send assets"}</h1><p className="muted">{send ? "Review the asset, network and recipient before your connected wallet signs." : "Prepare a withdrawal request and review its destination details."}</p></div>
        <button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button>
      </div>
      <div className="wallet-flow-steps" aria-label="Transfer steps">
        <div className="wallet-flow-step is-current"><span>1</span><div><b>Details</b><small>Asset and recipient</small></div></div>
        <div className="wallet-flow-connector"/>
        <div className="wallet-flow-step"><span>2</span><div><b>Review</b><small>Check the network</small></div></div>
        <div className="wallet-flow-connector"/>
        <div className="wallet-flow-step"><span>3</span><div><b>Confirm</b><small>Approve in wallet</small></div></div>
      </div>
      <div className="wallet-action-layout">
        <article className="panel wallet-form-card">
          <div className="wallet-card-heading"><span className="wallet-action-icon">{send ? "↗" : "⇥"}</span><div><h2>{send ? "Transfer details" : "Withdrawal details"}</h2><p>Fields marked below are required before continuing.</p></div></div>
          <label>Asset to {send ? "send" : "withdraw"}
            <select value={asset} onChange={e => { setAsset(e.target.value); setAmount(""); setMessage(""); }}>
              {assets.map(a => { const rawAvailable = a.available_balance ?? a.available ?? a.balance; const parsedAvailable = rawAvailable === null || rawAvailable === undefined || String(rawAvailable).trim() === "" || typeof rawAvailable === "boolean" ? NaN : Number(rawAvailable); const availableLabel = Number.isFinite(parsedAvailable) && parsedAvailable >= 0 ? number(parsedAvailable) : "Unavailable"; return <option key={a.symbol} value={a.symbol}>{a.symbol} · {availableLabel} available</option>; })}
            </select>
          </label>
          <div className="wallet-amount-box">
            <div className="wallet-field-topline"><label htmlFor="wallet-send-amount">Amount</label><button type="button" className="amount-max" onClick={useMaxAvailable} disabled={availableForAsset <= 0 || busy}>Use MAX</button></div>
            <div className="wallet-amount-input-row"><input id="wallet-send-amount" type="number" min="0" max={availableForAsset > 0 ? availableForAsset : undefined} step="any" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" aria-invalid={amountExceedsAvailable || amountInvalid}/><strong>{asset}</strong></div>
            <div className={amountExceedsAvailable || amountInvalid ? "amount-availability amount-error" : "amount-availability"}><span>Available balance: {number(availableForAsset)} {asset}</span>{amountExceedsAvailable ? <b>Amount exceeds your available balance.</b> : amountInvalid ? <b>Enter an amount greater than zero.</b> : null}</div>
            {amountUsd != null && <div className="wallet-estimate">Indicative value: <b>{money(amountUsd)}</b></div>}
          </div>
          <label>{send ? "Recipient wallet address" : "Withdrawal destination"}
            <input value={destination} onChange={e => { setDestination(e.target.value); setMessage(""); }} placeholder={network === "bitcoin" ? "bc1… or 1… / 3…" : "0x…"} autoComplete="off" spellCheck="false"/>
          </label>
          {send && binanceDepositTargets.length > 0 && <div className="security-note">
            <b>Deposit to your Binance Web3 Wallet</b>
            <div className="address-row-actions" style={{ marginTop: 8 }}>
              {binanceDepositTargets.map(item => <button
                key={item.network + ":" + item.address}
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setDestination(item.address);
                  setNetwork(item.network);
                  setSelectedSourceAddress("");
                  setMessage("Binance Web3 Wallet destination filled. Review the asset, network, amount and fee before approving in your source wallet.");
                }}
              >Use Binance Wallet · {item.network === "bnb" ? "BNB Chain" : "Ethereum"}</button>)}
            </div>
            <small>Choose the matching mainnet address. Confirm that Binance Web3 Wallet supports the selected asset on this network. This only fills the recipient; it does not initiate a transfer.</small>
          </div>}
          <label>Network
            <select value={network} onChange={e => { setNetwork(e.target.value); setSelectedSourceAddress(""); setMessage(""); }} disabled={!networkOptions.length}>
              {networkOptions.length ? networkOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>) : <option value="">No supported network</option>}
            </select>
          </label>
          <label>Source address
            <select value={selectedSourceAddress} onChange={e => setSelectedSourceAddress(e.target.value)} disabled={!withdrawalAddresses.length}>
              <option value="">Select an attached source address</option>
              {withdrawalAddresses.filter(item => item.network === network).map(item => (
                <option key={item.network + ":" + item.address} value={item.address} disabled={["ethereum", "bnb", "sepolia"].includes(network) && item.ownership_verified !== true}>
                  {item.label || "Wallet"} · {item.address.slice(0, 8)}…{item.address.slice(-6)}{["ethereum", "bnb", "sepolia"].includes(network) ? (item.ownership_verified ? " · Verified" : " · Verify first") : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="security-note">EVM transfers and withdrawals require a signature-verified source address. Signing the ownership message does not send funds. Sepolia remains a test network.</div>
          <div className={destination ? (destinationLooksValid ? "wallet-network-check is-valid" : "wallet-network-check is-warning") : "wallet-network-check"}>
            <span>{destination ? (destinationLooksValid ? "✓" : "!") : "i"}</span>
            <div><b>{destination ? (destinationLooksValid ? "Address format looks valid" : "Check the destination address") : "Network compatibility matters"}</b><small>Use an address for the selected network. A valid-looking address does not prove ownership or guarantee that the destination supports this asset.</small></div>
          </div>
          <label>Note <span className="wallet-optional">(optional)</span><textarea value={note} onChange={e => setNote(e.target.value)} maxLength="200" placeholder="Add a note for your records"/></label>
          {message && <div role="status" className={/accepted|broadcast|verified|reconciled/i.test(message) ? "feature-success" : "feature-error"}>{message}</div>}
          <button className="primary feature-submit wallet-submit" disabled={busy || !amount || amountInvalid || amountExceedsAvailable || availableForAsset === null || availableForAsset <= 0 || !destinationLooksValid || !selectedSourceAddress || !assets.some(item => item.symbol === asset) || !networkOptions.length || !network} onClick={() => submit(send ? "/api/v1/transfers" : "/api/v1/withdrawals")}>{busy ? "Processing securely…" : send ? "Continue to wallet confirmation →" : "Submit withdrawal request →"}</button>
          <p className="wallet-form-footnote">You will see a wallet approval prompt for supported live transfers. Never share a recovery phrase or private key with anyone.</p>
        </article>
        <aside className="wallet-review-column">
          <article className="panel wallet-review-card">
            <span className="feature-kicker">TRANSFER SUMMARY</span>
            <div className="wallet-summary-amount">{amount && Number(amount) > 0 ? number(amount) : "0.00"} <small>{asset}</small></div>
            <div className="wallet-summary-row"><span>From</span><b>Active World Wallet</b></div>
            <div className="wallet-summary-row"><span>Network</span><b>{networkOptions.find(n => n.value === network)?.label || "Not selected"}</b></div>
            <div className="wallet-summary-row"><span>To</span><code>{destination ? destination.slice(0, 9) + "…" + destination.slice(-6) : "Recipient not entered"}</code></div>
            <div className="wallet-summary-divider"/>
            <div className="wallet-summary-row"><span>Available USD balance</span><b>{wallet.valuation_complete === false || wallet.available_balance_usd == null ? "Valuation unavailable" : money(wallet.available_balance_usd)}</b></div>
            <div className="wallet-summary-row"><span>Network fee</span><b className="wallet-fee-note">Shown by signer if available</b></div>
          </article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">✓</span><div><b>Self-custody stays yours</b><p>World Wallet AI does not ask for or store your external wallet's private key. Review the address and network in your wallet before signing.</p></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">!</span><div><b>Transactions may be irreversible</b><p>Confirm the asset, chain, recipient and amount. Do not send testnet assets to a mainnet address expecting real value.</p></div></article>
        </aside>
      </div>
    </section>;
  }

  if (active === "Deposit") {
    const depositOptions = receiveNetworksForAsset(asset);
    const compatibleAddresses = addresses.filter(item =>
      depositOptions.some(option => option.value === item.network) &&
      (receiveNetwork === "all" || receiveNetwork === item.network)
    );
    return <section className="content feature-content wallet-action-page">
      <div className="page-heading"><div><p className="eyebrow">WALLET / FUNDING</p><h1>Deposit to wallet</h1><p className="muted">Follow the funding steps for your selected asset and network.</p></div><button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button></div>
      <div className="wallet-receive-layout">
        <article className="panel wallet-form-card">
          <div className="wallet-card-heading"><span className="wallet-action-icon receive-icon">↓</span><div><h2>Prepare a deposit</h2><p>Select the exact asset and network before sending funds.</p></div></div>
          <label>Asset to deposit<select value={asset} onChange={e => { setAsset(e.target.value); setReceiveNetwork("all"); setAddressMessage(""); }}>{selectableWalletAssets.map(item => <option key={item.symbol} value={item.symbol}>{item.symbol} · {item.name || item.symbol}</option>)}</select></label>
          <label>Deposit network<select value={receiveNetwork} onChange={e => setReceiveNetwork(e.target.value)}><option value="all">All compatible networks</option>{depositOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <div className="wallet-network-check is-warning"><span>!</span><div><b>Check the network before sending</b><small>Only send {asset} through a network shown for the destination address. Mainnet funds and testnet tokens are not interchangeable.</small></div></div>
          {addressMessage && <div role="status" className={/unable|failed|error/i.test(addressMessage) ? "feature-error" : "feature-success"}>{addressMessage}</div>}
          <h3>Step 1 · Choose a destination address</h3>
          <div className="wallet-address-list">
            {compatibleAddresses.length ? compatibleAddresses.map(item => <div className="wallet-address-card" key={item.network + ":" + item.address}>
              <div className="wallet-address-card-top"><div><span className="wallet-address-network-dot"/><b>{({ethereum:"Ethereum Mainnet",bnb:"BNB Chain",polygon:"Polygon PoS Mainnet",bitcoin:"Bitcoin",sepolia:"Ethereum Sepolia",solana_mainnet:"Solana Mainnet",solana_devnet:"Solana Devnet"})[item.network] || item.network}</b></div><span className="wallet-address-tag">{item.network === "sepolia" || item.network === "solana_devnet" ? "TESTNET" : "MAINNET"}</span></div>
              <code>{item.address}</code>
              <small className="muted">{item.ownership_verified === true ? "Ownership verified · eligible for verified deposit sync." : "Ownership not verified by server · this address is not included in verified deposit sync."}</small>
              <div className="wallet-address-card-bottom"><small>{item.label || "Connected wallet address"}</small><button className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(item.address); setCopiedAddress(item.address); window.setTimeout(() => setCopiedAddress(""), 1800); } catch { setAddressMessage("Clipboard unavailable. Select the address and copy it manually."); } }}>{copiedAddress === item.address ? "✓ Copied" : "Copy deposit address"}</button></div>
            </div>) : <div className="wallet-empty-address"><span>⌁</span><b>No matching deposit address</b><p>Add or connect a public address for this network first. No address will be invented for you.</p><button className="primary" onClick={() => setActive("Wallets")}>Manage wallet addresses →</button></div>}
          </div>
          <h3>Step 2 · Send from the source wallet</h3>
          <p className="muted">Open the wallet or exchange holding your funds, choose the same asset and network, paste the copied address, and review the address and network carefully before confirming.</p>
          <h3>Step 3 · Verify the transaction</h3>
          <div className="wallet-network-check"><span>i</span><div><b>Sync incoming on-chain activity</b><small>Sync scans ownership-verified wallet addresses and saves real incoming/outgoing transaction observations, receipt status and confirmation counts. A successful sync request alone does not confirm a deposit.</small></div></div>
          <button type="button" className="secondary" onClick={syncDepositHistory} disabled={syncBusy || !accessToken || !activeWalletId}>
            {syncBusy ? "Syncing verified wallet addresses…" : "↻ Sync incoming transaction history"}
          </button>
          {syncMessage && <div role="status" className={/failed|unavailable|warning|partial|could not|incomplete/i.test(syncMessage) ? "feature-error" : "feature-success"}>{syncMessage}</div>}
          {asset === "BALMZ-SOL-DEVNET" && <article className="panel wallet-review-card" aria-labelledby="solana-devnet-deposit-verification">
            <span className="feature-kicker">SOLANA DEVNET TEST FLOW</span>
            <h3 id="solana-devnet-deposit-verification">Verify a BALMZ Devnet deposit</h3>
            <p className="muted">After BALMZ-SOL-DEVNET reaches your connected Solana Devnet address, paste its transaction signature. The API checks the finalized on-chain transfer and records it once.</p>
            <label>Solana Devnet transaction signature
              <input value={devnetDepositSignature} onChange={event => setDevnetDepositSignature(event.target.value)} placeholder="Paste transaction signature" autoComplete="off" spellCheck="false" />
            </label>
            {devnetDepositMessage && <div role="status" className={/could not|not found|failed|invalid|error|sign in/i.test(devnetDepositMessage) ? "feature-error" : "feature-success"}>{devnetDepositMessage}</div>}
            {devnetDepositResult && <div className="wallet-summary-row"><span>Recorded Devnet amount</span><b>{number(devnetDepositResult.amount)} BALMZ-SOL-DEVNET</b></div>}
            <button className="primary feature-submit" onClick={verifyDevnetDeposit} disabled={devnetDepositBusy || !devnetDepositSignature.trim() || !accessToken}>
              {devnetDepositBusy ? "Checking finalized transaction…" : "Verify Devnet deposit →"}
            </button>
            <div className="wallet-network-check is-warning"><span>!</span><div><b>Devnet only — not Mainnet funding</b><small>This confirms a test-network deposit for testing the wallet workflow. It does not fund, broadcast, or settle a real Mainnet transaction.</small></div></div>
          </article>}

        </article>
        <aside className="wallet-review-column">
          {renderIncomingHistoryPanel("Deposit history", "No verified deposits are recorded for this asset and network yet.")}
          <article className="panel wallet-review-card"><span className="feature-kicker">DEPOSIT CHECKLIST</span><div className="wallet-summary-row"><span>Asset</span><b>{asset}</b></div><div className="wallet-summary-row"><span>Addresses available</span><b>{compatibleAddresses.length}</b></div><div className="wallet-summary-divider"/><div className="wallet-summary-row"><span>Before sending</span><b>Verify network</b></div><div className="wallet-summary-row"><span>After sending</span><b>Verify on explorer</b></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">✓</span><div><b>Never share your secret phrase</b><p>A deposit only needs the correct public receiving address. Never provide a seed phrase or private key to a sender.</p></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">!</span><div><b>Testnet warning</b><p>Sepolia is for testing only. Do not send real mainnet funds to a Sepolia address.</p></div></article>
        </aside>
      </div>
    </section>;
  }

  const compatibleReceiveAddresses = addresses.filter(item => networksForAsset(asset).some(n => n.value === String(item.network || "").toLowerCase()));

  if (active === "Receive") {
    const receiveOptions = receiveNetworksForAsset(asset);
    const compatibleAddresses = addresses.filter(item =>
      receiveOptions.some(option => option.value === item.network) &&
      (receiveNetwork === "all" || receiveNetwork === item.network)
    );
    return <section className="content feature-content wallet-action-page">
      <div className="page-heading"><div><p className="eyebrow">WALLET / RECEIVE</p><h1>Receive assets</h1><p className="muted">Share your public receiving address with the sender. Use Deposit for funding instructions and verification steps.</p></div><button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button></div>
      <div className="wallet-receive-layout">
        <article className="panel wallet-form-card">
          <div className="wallet-card-heading"><span className="wallet-action-icon receive-icon">↙</span><div><h2>Receiving address</h2><p>Copy the public address to share with the person sending you funds.</p></div></div>
          <label>Asset to receive
            <select value={asset} onChange={e => { setAsset(e.target.value); setReceiveNetwork("all"); setAddressMessage(""); }}>
              {selectableWalletAssets.map(item => <option key={item.symbol} value={item.symbol}>{item.symbol} · {item.name || item.symbol}</option>)}
            </select>
          </label>
          <label>Network filter
            <select value={receiveNetwork} onChange={e => setReceiveNetwork(e.target.value)}>
              <option value="all">All compatible networks</option>
              {receiveOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <div className="wallet-network-check"><span>i</span><div><b>Always match the sender's network</b><small>For example, USDT on Ethereum must be sent to your Ethereum-compatible address, not to a Bitcoin or Solana address.</small></div></div>
          {addressMessage && <div role="status" className={/unable|failed|error/i.test(addressMessage) ? "feature-error" : "feature-success"}>{addressMessage}</div>}
          <div className="wallet-address-list">
            {compatibleAddresses.length ? compatibleAddresses.map(item => <div className="wallet-address-card" key={item.network + ":" + item.address}>
              <div className="wallet-address-card-top"><div><span className="wallet-address-network-dot"/><b>{({ethereum:"Ethereum Mainnet",bnb:"BNB Chain",polygon:"Polygon PoS Mainnet",bitcoin:"Bitcoin",sepolia:"Ethereum Sepolia",solana_mainnet:"Solana Mainnet",solana_devnet:"Solana Devnet"})[item.network] || item.network}</b></div><span className="wallet-address-tag">{item.network === "sepolia" || item.network === "solana_devnet" ? "TESTNET" : "MAINNET"}</span></div>
              <code>{item.address}</code>
              <small className="muted">{item.ownership_verified === true ? "Ownership verified · eligible for verified deposit sync." : "Ownership not verified by server · this address is not included in verified deposit sync."}</small>
              {item.local && <small className="muted">{item.generated ? "Generated for this self-custody wallet" : "Connected external public address"}{item.walletNumber ? " · Wallet ID " + item.walletNumber : ""}. No private key is sent to the server.</small>}
              <div className="wallet-address-card-bottom"><small>{item.label || "Connected wallet address"}</small><button className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(item.address); setCopiedAddress(item.address); window.setTimeout(() => setCopiedAddress(""), 1800); } catch { setAddressMessage("Clipboard unavailable. Select the address and copy it manually."); } }}>{copiedAddress === item.address ? "✓ Copied" : "Copy address"}</button></div>
            </div>) : <div className="wallet-empty-address"><span>⌁</span><b>No compatible address connected</b><p>{receiveOptions.length ? "Create a complete self-custody wallet in Wallets. Its receiving addresses will be generated automatically and saved to this wallet; external wallet connection is optional." : "This asset does not yet have a supported receiving network configured in this interface."}</p><button className="primary" onClick={() => setActive("Wallets")}>Create or select wallet →</button></div>}
          </div>
        </article>
        <aside className="wallet-review-column">
          {renderIncomingHistoryPanel("Received history", "No incoming transactions are recorded for this asset and network yet.")}
          <article className="panel wallet-review-card wallet-receive-sidecard"><span className="feature-kicker">RECEIVING ASSET</span><div className="wallet-receive-asset"><span>{asset === "BTC" ? "₿" : asset === "ETH" ? "Ξ" : asset === "BNB" ? "◆" : asset === "USDT" || asset === "USDC" ? "$" : asset.slice(0,1)}</span><div><b>{asset}</b><small>{assets.find(item => item.symbol === asset)?.name || asset}</small></div></div><div className="wallet-summary-divider"/><div className="wallet-summary-row"><span>Available balance</span><b>{selectedAssetAvailable === null ? "Unavailable" : number(selectedAssetAvailable) + " " + asset}</b></div><div className="wallet-summary-row"><span>USD value</span><b>{selectedWalletAsset?.price_available === false || selectedWalletAsset?.value_usd == null ? "Price unavailable" : money(selectedWalletAsset.value_usd)}</b></div><div className="wallet-summary-row"><span>Addresses shown</span><b>{compatibleAddresses.length}</b></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">✓</span><div><b>Public address only</b><p>Receiving does not require sharing a private key. Only share the public address shown for the matching network.</p></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">!</span><div><b>Testnet warning</b><p>Sepolia and Solana Devnet addresses are for testing. Test tokens are not mainnet funds.</p></div></article>
        </aside>
      </div>
    </section>;
  }

  if (active === "Swap") {
    // BALMZ quote support is intentionally limited to the verified Ethereum
    // Mainnet BALMZ/WETH pool. Other assets must not inherit indicative prices
    // and be presented as executable routes.
    const swapAssets = [
      { symbol: "BALMZ", name: "BALMZ · Ethereum Mainnet" },
      { symbol: "ETH", name: "ETH · WETH pool route" },
    ];
    const fromItem = assets.find(item => item.symbol === swapFrom);
    const rawAvailable = fromItem?.available_balance ?? fromItem?.available ?? fromItem?.balance;
    const parsedAvailable = rawAvailable === null || rawAvailable === undefined || rawAvailable === ""
      ? null
      : Number(rawAvailable);
    const swapAvailable = parsedAvailable !== null && Number.isFinite(parsedAvailable)
      ? Math.max(0, parsedAvailable)
      : null;
    const parsedSwapAmount = Number(swapAmount);
    const swapAmountValid = swapAmount !== "" && Number.isFinite(parsedSwapAmount) && parsedSwapAmount > 0;
    const supportedPair = isSupportedBalmzConvertPair(swapFrom, swapTo);
    const quoteIsCurrent = Boolean(
      swapQuote &&
      swapQuote.fromSymbol === swapFrom &&
      swapQuote.toSymbol === swapTo &&
      swapQuote.amountIn === swapAmount
    );
    const resetSwapQuote = () => {
      swapQuoteGenerationRef.current += 1;
      okxDexQuoteGenerationRef.current += 1;
      setSwapQuote(null);
      setSwapQuoteError("");
      setSwapQuoteBusy(false);
      setOkxDexQuote(null);
      setOkxDexQuoteError("");
      setOkxDexQuoteBusy(false);
      setSwapNotice("");
    };
    const requestSwapQuote = async () => {
      if (!swapAmountValid || !supportedPair || swapQuoteBusy) return;
      const requestGeneration = ++swapQuoteGenerationRef.current;
      setSwapQuoteBusy(true);
      setSwapQuote(null);
      setSwapQuoteError("");
      setSwapNotice("");
      try {
        const quote = await getBalmzEthereumQuote({
          amount: swapAmount,
          fromSymbol: swapFrom,
          toSymbol: swapTo,
        });
        if (requestGeneration !== swapQuoteGenerationRef.current) return;
        setSwapQuote(quote);
      } catch (error) {
        if (requestGeneration !== swapQuoteGenerationRef.current) return;
        setSwapQuoteError(error?.message || "A fresh Ethereum Mainnet quote is unavailable.");
      } finally {
        if (requestGeneration === swapQuoteGenerationRef.current) setSwapQuoteBusy(false);
      }
    };
    const requestOkxDexQuote = async () => {
      if (!swapAmountValid || !supportedPair || okxDexQuoteBusy) return;
      const requestGeneration = ++okxDexQuoteGenerationRef.current;
      setOkxDexQuoteBusy(true);
      setOkxDexQuote(null);
      setOkxDexQuoteError("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/swap/balmz/okx-quote", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
          body: JSON.stringify({ amount: swapAmount, from_symbol: swapFrom, to_symbol: swapTo }),
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (requestGeneration !== okxDexQuoteGenerationRef.current) return;
        if (!response.ok) throw new Error(data.detail || "OKX could not confirm a Uniswap V3 BALMZ/WETH route.");
        if (data.routeVerified !== true || data.routeProtocol !== "Uniswap V3" || data.executionEnabled !== false) {
          throw new Error("OKX returned a response that did not pass the expected read-only route checks.");
        }
        setOkxDexQuote(data);
      } catch (error) {
        if (requestGeneration !== okxDexQuoteGenerationRef.current) return;
        setOkxDexQuoteError(error?.message || "OKX DEX route verification is unavailable.");
      } finally {
        if (requestGeneration === okxDexQuoteGenerationRef.current) setOkxDexQuoteBusy(false);
      }
    };
    const okxQuoteIsCurrent = Boolean(okxDexQuote && okxDexQuote.fromSymbol === swapFrom && okxDexQuote.toSymbol === swapTo && okxDexQuote.amountInBaseUnits === String(Math.round(parsedSwapAmount * 1e18)));
    return <section className="content feature-content wallet-action-page">
      <div className="page-heading"><div><p className="eyebrow">WALLET / CONVERT</p><h1>Convert BALMZ</h1><p className="muted">Read a fresh quote from the Ethereum Mainnet BALMZ/WETH liquidity pool. No transaction is sent.</p></div><button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button></div>
      <div className="wallet-swap-layout">
        <article className="panel wallet-form-card wallet-swap-card">
          <div className="wallet-card-heading"><span className="wallet-action-icon swap-icon">⇄</span><div><h2>On-chain conversion quote</h2><p>Uniswap v3 · Ethereum Mainnet · 0.05% pool fee</p></div></div>
          <div className="wallet-swap-token-box">
            <div className="wallet-field-topline"><label htmlFor="swap-amount">You pay</label><span>{swapAvailable === null ? "Wallet balance unavailable" : "Available: " + number(swapAvailable) + " " + swapFrom}</span></div>
            <div className="wallet-swap-input-row"><input id="swap-amount" type="number" min="0" step="any" value={swapAmount} onChange={event => { resetSwapQuote(); setSwapAmount(event.target.value); }} placeholder="0.00"/><select value={swapFrom} onChange={event => { const next = event.target.value; resetSwapQuote(); setSwapFrom(next); setSwapTo(next === "BALMZ" ? "ETH" : "BALMZ"); }} aria-label="Asset to convert from">{swapAssets.map(item => <option key={item.symbol} value={item.symbol}>{item.symbol}</option>)}</select></div>
            <button type="button" className="amount-max" onClick={() => { resetSwapQuote(); setSwapAmount(String(swapAvailable)); }} disabled={swapAvailable === null || swapAvailable <= 0}>Use available balance</button>
          </div>
          <button type="button" className="wallet-swap-direction" aria-label="Switch conversion direction" onClick={() => { resetSwapQuote(); setSwapFrom(swapTo); setSwapTo(swapFrom); }}>⇅</button>
          <div className="wallet-swap-token-box">
            <div className="wallet-field-topline"><label>Quoted receive</label><span>{quoteIsCurrent ? "On-chain quote" : "Awaiting live quote"}</span></div>
            <div className="wallet-swap-input-row"><div className="wallet-swap-output">{quoteIsCurrent ? swapQuote.amountOut : "—"}</div><select value={swapTo} onChange={event => { resetSwapQuote(); setSwapTo(event.target.value); setSwapFrom(event.target.value === "BALMZ" ? "ETH" : "BALMZ"); }} aria-label="Asset to convert to">{swapAssets.filter(item => item.symbol !== swapFrom).map(item => <option key={item.symbol} value={item.symbol}>{item.symbol === "ETH" ? "ETH (WETH)" : item.symbol}</option>)}</select></div>
            <small className="wallet-swap-rate">ETH is quoted as WETH because the selected Uniswap v3 pool is BALMZ/WETH. This screen does not unwrap WETH or execute a swap.</small>
          </div>
          {swapQuoteError && <div role="alert" className="feature-error">{swapQuoteError}</div>}
          {swapQuoteBusy && <div className="wallet-network-check"><span>…</span><div><b>Checking Ethereum Mainnet</b><small>Verifying the pool contracts, current liquidity and a read-only Uniswap QuoterV2 simulation.</small></div></div>}
          {quoteIsCurrent && <div className="balmz-quote-details" role="status">
            <div><b>Read-only quote returned</b><small>Block {Number(swapQuote.blockNumber).toLocaleString()} · {new Date(swapQuote.quotedAt).toLocaleTimeString()}</small></div>
            <div><span>Pool fee</span><b>0.05%</b></div>
            <div><span>Pool token balances</span><b>{swapQuote.balmzPoolBalance} BALMZ · {swapQuote.wethPoolBalance} WETH</b></div>
            <div><span>Quoter gas estimate</span><b>{Number(swapQuote.gasEstimate).toLocaleString()} gas</b></div>
            <a href={"https://etherscan.io/address/" + BALMZ_WETH_UNISWAP_V3_POOL} target="_blank" rel="noopener noreferrer">View BALMZ/WETH pool ↗</a>
          </div>}
          <button type="button" className="primary feature-submit wallet-submit" onClick={requestSwapQuote} disabled={!swapAmountValid || !supportedPair || swapQuoteBusy}>{swapQuoteBusy ? "Checking quote…" : "Check live on-chain quote"}</button>
          <button type="button" className="secondary wallet-submit" onClick={requestOkxDexQuote} disabled={!swapAmountValid || !supportedPair || okxDexQuoteBusy}>{okxDexQuoteBusy ? "Checking OKX route…" : "Verify route with OKX Web3 Swap"}</button>
          {okxDexQuoteError && <div role="alert" className="feature-error">{okxDexQuoteError}</div>}
          {okxDexQuoteBusy && <div className="wallet-network-check"><span>…</span><div><b>Checking OKX DEX</b><small>Requesting an authenticated quote limited to OKX Uniswap V3 liquidity.</small></div></div>}
          {okxQuoteIsCurrent && <div className="balmz-quote-details" role="status">
            <div><b>OKX Uniswap V3 route verified</b><small>{okxDexQuote.quotedAt} · Ethereum Mainnet</small></div>
            <div><span>OKX quoted output</span><b>{okxDexQuote.amountOut} {okxDexQuote.toSymbol}</b></div>
            <div><span>Price impact</span><b>{(Number(okxDexQuote.priceImpactRatio) * 100).toFixed(2)}%</b></div>
            <div><span>Estimated gas</span><b>{okxDexQuote.estimatedGas || "Not returned"}</b></div>
            <div><span>Specific pool address</span><b>{okxDexQuote.specificPoolAddressVerified ? "Verified" : "Not exposed by OKX"}</b></div>
            <small>{okxDexQuote.note}</small>
          </div>}
          <button type="button" className="secondary wallet-submit" disabled aria-disabled="true">Swap execution is not enabled</button>
          <p className="wallet-form-footnote">This is a read-only quote, not a guaranteed fill. It does not verify your wallet balance or allowance. World Wallet AI does not request token approval, sign a transaction, submit a swap, or broadcast funds from this screen. OKX route verification is read-only; the quote API does not disclose the exact pool address. A separate implementation and your explicit approval would be required to execute any conversion.</p>
        </article>
        <aside className="wallet-review-column">
          <article className="panel wallet-review-card"><span className="feature-kicker">CONVERSION SUMMARY</span><div className="wallet-summary-row"><span>Network</span><b>Ethereum Mainnet · chain ID 1</b></div><div className="wallet-summary-row"><span>From</span><b>{swapFrom}</b></div><div className="wallet-summary-row"><span>To</span><b>{swapTo === "ETH" ? "WETH (ETH equivalent)" : swapTo}</b></div><div className="wallet-summary-row"><span>Pay amount</span><b>{swapAmountValid ? swapAmount + " " + swapFrom : "—"}</b></div><div className="wallet-summary-row"><span>Quoted output</span><b>{quoteIsCurrent ? swapQuote.amountOut + " " + swapTo : "No quote yet"}</b></div><div className="wallet-summary-row"><span>Pool BALMZ balance</span><b>{quoteIsCurrent ? swapQuote.balmzPoolBalance + " BALMZ" : "Not checked"}</b></div><div className="wallet-summary-row"><span>Pool WETH balance</span><b>{quoteIsCurrent ? swapQuote.wethPoolBalance + " WETH" : "Not checked"}</b></div><div className="wallet-summary-row"><span>Pool active liquidity</span><b>{quoteIsCurrent ? "Non-zero at quote time" : "Not checked"}</b></div><div className="wallet-summary-row"><span>Quote block</span><b>{quoteIsCurrent ? Number(swapQuote.blockNumber).toLocaleString() : "—"}</b></div><div className="wallet-summary-row"><span>OKX route</span><b>{okxQuoteIsCurrent ? "Uniswap V3 verified" : "Not checked"}</b></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">✓</span><div><b>Read-only by design</b><p>Only public contract reads and an eth_call quote simulation are used. No wallet connection or signature is requested.</p></div></article>
          <article className="panel wallet-safety-card"><span className="wallet-safety-shield">!</span><div><b>Only one verified route is configured</b><p>Direct BALMZ ↔ WETH on Ethereum Mainnet. BALMZ conversions to USDT, USDC, BTC or BNB are not advertised until a real route is independently checked.</p></div></article>
        </aside>
      </div>
    </section>;
  }

  if (active === "Transactions" && focusedTransaction) {
    const transaction = focusedTransaction;
    const explorerUrl = transactionExplorerUrl(transaction);
    const tokenUrl = tokenExplorerUrl(transaction);
    const symbol = transaction.asset || transaction.symbol || String(transaction.description || "").split(" • ")[0] || "Unknown asset";
    const network = String(transaction.network || "").toLowerCase();
    const explorerName = network === "bitcoin" || symbol === "BTC" ? "Blockstream" : network === "bnb" || symbol === "BNB" || symbol === "USDT-BNB" ? "BscScan" : network === "sepolia" || symbol === "BALMZ-SEP" ? "Sepolia Etherscan" : "Etherscan";
    const balmzFallback = symbol === "BALMZ-SEP" || network === "sepolia" ? "https://sepolia.etherscan.io/" : network === "bnb" ? "https://bscscan.com/" : "https://etherscan.io/tokens";
    const receiptState = transaction.receipt_state || (["confirmed", "settled"].includes(transaction.status) ? "confirmed" : transaction.status === "failed" && transaction.tx_hash ? "failed" : transaction.status === "reorged" ? "reorged" : transaction.tx_hash ? "pending" : "not_broadcast");
    const receiptLabel = receiptState === "confirmed" ? "Verified on-chain" : receiptState === "failed" ? "Failed on-chain" : receiptState === "reorged" ? "Reorganisation detected" : receiptState === "pending" ? "Waiting for chain confirmation" : "No blockchain receipt";
    const retryTransactionVerification = async () => {
      if (!transaction.id || !transaction.tx_hash || toolBusy) return;
      setToolBusy(true);
      setMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/transactions/settle", {
          method: "POST",
          headers: { ...(await walletAuthHeaders(accessToken)), "Content-Type": "application/json" },
          body: JSON.stringify({ transaction_id: transaction.id, tx_hash: transaction.tx_hash }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Could not verify this transaction yet.");
        const verified = data.status === "confirmed";
        setFocusedTransaction?.({
          ...transaction,
          status: verified ? "settled" : data.status || "broadcast_pending",
          receipt_state: verified ? "confirmed" : "pending",
          tx_hash: data.tx_hash || transaction.tx_hash,
          confirmations: data.confirmations ?? transaction.confirmations ?? 0,
          block_height: data.block_height ?? transaction.block_height,
        });
        await loadTransactionHistory({ offset: 0, append: false });
        setMessage(verified
          ? "The transaction hash was independently verified on-chain."
          : "The transaction hash is saved, but chain confirmation is still pending. Do not submit the transfer again.");
      } catch (error) {
        setMessage(error?.message || "Transaction verification is temporarily unavailable. The saved hash and reservation remain pending.");
      } finally {
        setToolBusy(false);
      }
    };
    return <section className="content feature-content transaction-detail-view">
      <div className="page-heading"><div><button className="back-btn" onClick={() => setFocusedTransaction?.(null)}>← Back to transaction history</button><p className="eyebrow">TRANSACTION DETAILS</p><h1>{transaction.type || "Transfer"}</h1><p className="muted">{symbol} · {transaction.status || "Recorded"}</p></div>
        <div className="page-actions">{explorerUrl && <a className="primary explorer-button" href={explorerUrl} target="_blank" rel="noopener noreferrer">View on {explorerName} ↗</a>}</div>
      </div>
      <article className="panel transaction-detail-card">
        <div className="transaction-detail-amount"><small>AMOUNT</small><strong>{transaction.amount || "—"}</strong></div>
        <div className="transaction-detail-grid">
          <div className="transaction-detail-wide"><small>World Wallet AI reference</small>{transaction.reference ? <code>{transaction.reference}</code> : <span>Not assigned</span>}</div>
          <div><small>Asset</small><b>{symbol}</b></div><div><small>Status</small><b className={transaction.status === "confirmed" || transaction.status === "settled" ? "positive" : transaction.status === "failed" || transaction.status === "reorged" ? "negative" : "neutral"}>{transaction.status || "Recorded"}</b></div>
          <div><small>Network</small><b>{transaction.network || "Not supplied by transaction record"}</b></div><div><small>Time</small><b>{transaction.time || "—"}</b></div>
          <div><small>Confirmations</small><b>{transaction.confirmations == null ? "—" : Number(transaction.confirmations).toLocaleString()}</b></div><div><small>Block height</small><b>{transaction.block_height == null ? "—" : Number(transaction.block_height).toLocaleString()}</b></div>
          <div className="transaction-detail-wide"><small>Transaction hash</small>{transaction.tx_hash ? <code>{transaction.tx_hash}</code> : <span>Not available — this record may not have been broadcast to a blockchain.</span>}</div>
          <div className="transaction-detail-wide"><small>From address</small>{transaction.from_address || transaction.from ? <code>{transaction.from_address || transaction.from}</code> : <span>Not supplied</span>}</div>
          <div className="transaction-detail-wide"><small>To address</small>{transaction.to_address || transaction.to ? <code>{transaction.to_address || transaction.to}</code> : <span>Not supplied</span>}</div>
          {transaction.token_contract_address && <div className="transaction-detail-wide"><small>Token contract</small><code>{transaction.token_contract_address}</code></div>}
          {transaction.block_hash && <div className="transaction-detail-wide"><small>Receipt block hash</small><code>{transaction.block_hash}</code></div>}
          {transaction.log_index != null && <div><small>Token transfer log index</small><b>{Number(transaction.log_index).toLocaleString()}</b></div>}
          {transaction.description && <div className="transaction-detail-wide"><small>Description</small><span>{transaction.description}</span></div>}
        </div>
        <div className="token-explorer-row"><div><b>On-chain transaction receipt</b><small>{receiptLabel}{transaction.confirmations ? " · " + Number(transaction.confirmations).toLocaleString() + " confirmations" : ""}{transaction.block_height != null ? " · Block " + Number(transaction.block_height).toLocaleString() : ""}</small></div>
          {explorerUrl ? <a href={explorerUrl} target="_blank" rel="noopener noreferrer">Open receipt on {explorerName} ↗</a> : <span>Receipt link unavailable</span>}
        </div>
        {transaction.status === "broadcast_pending" && transaction.tx_hash && <div className="token-explorer-row"><div><b>Verification recovery</b><small>The hash is saved. Retry checks the same transaction; it does not broadcast or send funds again.</small></div><button type="button" className="secondary" disabled={toolBusy} onClick={retryTransactionVerification}>{toolBusy ? "Checking…" : "Retry on-chain verification"}</button></div>}
        
        {transaction.reference && <div className="security-note">World Wallet AI receipt reference: <code>{transaction.reference}</code>. The explorer is the source for the blockchain receipt and token transfer logs; this reference links the record inside wallet history.</div>}
        {tokenUrl && <div className="token-explorer-row"><div><b>Token contract explorer</b><small>Open the token contract on the same network as this transaction.</small></div><a href={tokenUrl} target="_blank" rel="noopener noreferrer">Open token contract ↗</a></div>}
        {explorerUrl ? <div className="security-note">Explorer lookup is read-only and opens this transaction on its recorded network. Pending, failed, or reorged records are not shown as confirmed.</div> : <div className="security-note">No compatible explorer link is available because the transaction hash or network is missing. Check the original record before assuming a blockchain transfer occurred.</div>}
        {String(symbol).toUpperCase().startsWith("BALMZ") && !tokenUrl && <div className="token-explorer-row"><div><b>BALMZ token explorer</b><small>No verified contract address was included in this record.</small></div><a href={balmzFallback} target="_blank" rel="noopener noreferrer">Open network explorer ↗</a></div>}
      </article>
    </section>;
  }

  if (active === "Transactions") {
    const visibleHistoryTransactions = historyTransactions.filter(item => {
      const type = String(item.type || "").toLowerCase();
      const status = String(item.status || "recorded").toLowerCase();
      const term = historySearch.trim().toLowerCase();
      const searchable = [item.reference, item.type, item.asset, item.symbol, item.description, item.tx_hash, item.network, item.status, item.amount].join(" ").toLowerCase();
      const typeMatches = historyTypeFilter === "all" || type.includes(historyTypeFilter);
      const statusMatches = historyStatusFilter === "all"
        || (historyStatusFilter === "pending" && ["pending", "pending_review", "broadcast_pending", "unconfirmed"].includes(status))
        || (historyStatusFilter === "confirmed" && ["confirmed", "success", "settled"].includes(status))
        || (historyStatusFilter === "failed" && ["failed", "reorged", "rejected"].includes(status));
      return typeMatches && statusMatches && (!term || searchable.includes(term));
    });
    async function settleTransaction(transaction) {
      const requestedWalletId = activeWalletContextRef.current;
      const actionGeneration = ++transactionActionGenerationRef.current;
      if (!accessToken || !requestedWalletId || !transaction?.id) {
        setSyncMessage("Sign in and select the owning wallet before verifying settlement.");
        return;
      }
      const txHash = window.prompt("Enter the real blockchain transaction hash for this request:");
      if (!txHash) return;
      setSyncBusy(true);
      setSyncMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/transactions/settle", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken, { "Content-Type": "application/json" }),
          body: JSON.stringify({ transaction_id: transaction.id, tx_hash: txHash.trim() }),
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (requestedWalletId !== activeWalletContextRef.current) return;
        if (!response.ok) throw new Error(data.detail || "Settlement verification failed.");
        if (typeof data.status !== "string" || !data.status.trim()) {
          throw new Error("The settlement service returned no verified status. Wallet history remains unchanged.");
        }

        const refreshed = await fetch(apiBaseUrl + "/api/v1/wallet/refresh", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
          cache: "no-store",
        });
        const refreshedData = await refreshed.json().catch(() => ({}));
        if (requestedWalletId !== activeWalletContextRef.current) return;
        if (refreshed.ok && Array.isArray(refreshedData.transactions) && Array.isArray(refreshedData.assets)) {
          onTransactionsUpdated?.(refreshedData.transactions);
          if (refreshedData.wallet) {
            onWalletUpdated?.({ wallet: refreshedData.wallet, assets: refreshedData.assets, updates: refreshedData.updates || [] });
          }
        }
        const historyLoaded = await loadTransactionHistory({ offset: 0, append: false });
        if (requestedWalletId !== activeWalletContextRef.current) return;
        const settlementMessage = data.status === "broadcast_pending"
          ? "Broadcast recorded. Waiting for blockchain confirmation."
          : data.status === "confirmed" || data.status === "settled"
            ? "Blockchain settlement was verified by the service."
            : "Settlement status updated to " + data.status + ". Review the saved transaction record before treating it as final.";
        setSyncMessage(settlementMessage + (historyLoaded ? "" : " Saved history could not be reloaded; use Retry."));
      } catch (error) {
        if (requestedWalletId === activeWalletContextRef.current) {
          setSyncMessage(error.message || "Settlement verification failed.");
        }
      } finally {
        if (actionGeneration === transactionActionGenerationRef.current) setSyncBusy(false);
      }
    }

    async function syncTransactions() {
      const requestedWalletId = activeWalletContextRef.current;
      const actionGeneration = ++transactionActionGenerationRef.current;
      if (!accessToken || !requestedWalletId) {
        setSyncMessage("Sign in and select an active wallet before syncing transactions.");
        return;
      }
      setSyncBusy(true);
      setSyncMessage("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/transactions/sync", {
          method: "POST",
          headers: await walletAuthHeaders(accessToken),
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (requestedWalletId !== activeWalletContextRef.current) return;
        if (!response.ok) throw new Error(data.detail || "Live transaction sync failed.");
        if (!Array.isArray(data.imported) || !Array.isArray(data.transactions)) {
          throw new Error("The transaction sync response was incomplete. Saved history was not replaced.");
        }
        onTransactionsUpdated?.(data.transactions);
        if (data.wallet && Array.isArray(data.assets)) {
          onWalletUpdated?.({ wallet: data.wallet, assets: data.assets, updates: data.updates || [] });
        }
        const historyLoaded = await loadTransactionHistory({ offset: 0, append: false });
        if (requestedWalletId !== activeWalletContextRef.current) return;
        const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
        const importedCount = data.imported.length;
        const syncTime = data.last_transaction_sync_at
          ? new Date(data.last_transaction_sync_at).toLocaleString()
          : "";
        const syncSummary = importedCount
          ? "Imported " + importedCount + " live blockchain transaction(s)."
          : "Sync completed; no new live wallet transactions were returned.";
        const messages = [];
        messages.push(warnings.length ? "PARTIAL SYNC — " + warnings.join(" • ") : syncSummary);
        messages.push(syncTime
          ? "Transaction sync time: " + syncTime
          : "A successful transaction-sync timestamp was not supplied; this does not prove every network synced.");
        if (!historyLoaded) messages.push("Saved transaction history could not be reloaded. Use Retry to check the saved records.");
        setSyncMessage(messages.join(" "));
      } catch (error) {
        if (requestedWalletId === activeWalletContextRef.current) {
          setSyncMessage(error.message || "Live transaction sync failed.");
        }
      } finally {
        if (actionGeneration === transactionActionGenerationRef.current) setSyncBusy(false);
      }
    }

    return <section className="content feature-content">
      <div className="page-heading">
        <div><p className="eyebrow">WALLET HISTORY</p><h1>Transactions</h1><p className="muted">Track wallet activity with blockchain transaction details when available.</p></div>
        <div className="page-actions"><button className="secondary" onClick={syncTransactions} disabled={syncBusy}>{syncBusy ? "Syncing live wallet…" : "↻ Sync live wallet"}</button><button className="primary" onClick={()=>setActive("Send")}>+ Send funds</button></div>
      </div>
      {syncMessage && <div role="status" className={/failed|unavailable|warning|not configured|no live transaction source|rate limit|latest block unavailable/i.test(syncMessage) ? "feature-error" : "feature-success"}>{syncMessage}</div>}
      {historyError && <div role="status" className="feature-error">{historyError} <button className="secondary" onClick={() => loadTransactionHistory({ offset: 0, append: false })} disabled={historyBusy}>Retry</button></div>}
      <article className="panel action-panel">
        <div className="panel-head">
          <div><h2>Wallet reconciliation</h2><span>Internal reservation, transaction-record and chain-sync cursor checks</span></div>
          <button className="secondary" onClick={loadWalletReconciliation} disabled={walletReconciliationBusy}>{walletReconciliationBusy ? "Checking…" : "↻ Recheck"}</button>
        </div>
        {walletReconciliationError && <div role="alert" className="feature-error">{walletReconciliationError}</div>}
        {walletReconciliation && <>
          <div className={walletReconciliation.status === "CLEAR" ? "feature-success" : "feature-error"} role="status">
            {walletReconciliation.status === "CLEAR" ? "Internal records are consistent in the checks performed." : "Review required: one or more internal wallet records need attention."}
          </div>
          <div className="tool-list">
            {(walletReconciliation.asset_checks || []).map(item => <div className="tool-row" key={item.asset}>
              <div><b>{item.asset} reservation</b><small>Reserved {item.reserved_balance} · Pending requests {item.pending_request_reservation}</small></div>
              <strong className={item.matches ? "positive" : "negative"}>{item.matches ? "Matched" : "Mismatch"}</strong>
            </div>)}
            {(walletReconciliation.transaction_status_counts || []).map(item => <div className="tool-row" key={item.status}>
              <div><b>{item.status} transactions</b><small>Recorded in this wallet</small></div><strong>{Number(item.count).toLocaleString()}</strong>
            </div>)}
            {(walletReconciliation.chain_sync_cursors || []).map(item => <div className="tool-row" key={item.source}>
              <div><b>{item.source} sync cursor</b><small>Block {Number(item.last_block).toLocaleString()} · {item.updated_at ? new Date(item.updated_at).toLocaleString() : "Timestamp unavailable"}</small></div>
              <strong>{item.age_seconds == null ? "Age unknown" : Math.floor(item.age_seconds / 60) + " min ago"}</strong>
            </div>)}
          </div>
          {(walletReconciliation.exceptions || []).length > 0 && <div className="security-note">
            <b>Exceptions</b>
            {(walletReconciliation.exceptions || []).map((item,index) => <div key={(item.type || "exception") + index}>
              {item.type === "reservation_mismatch"
                ? item.asset + ": reserved " + item.reserved_balance + ", expected " + item.pending_request_reservation
                : (item.reference || item.transaction_id || "Transaction") + ": " + item.type + " · " + (item.network || "network unavailable")}
            </div>)}
          </div>}
          <small className="muted">Checked {walletReconciliation.checked_at ? new Date(walletReconciliation.checked_at).toLocaleString() : "time unavailable"} · Source: internal records only.</small>
        </>}
        {!walletReconciliation && !walletReconciliationBusy && !walletReconciliationError && <div className="live-chart-empty">No reconciliation snapshot loaded yet.</div>}
        <p className="security-note">This report does not query blockchain RPCs, change balances, release reservations, or prove current chain finality. Use live wallet sync and the matching chain explorer for on-chain verification.</p>
      </article>
      <article className="panel transaction-panel">
        <div className="transaction-filter-bar"><span>Recorded wallet activity</span><small>Showing {visibleHistoryTransactions.length} of {historyTransactions.length} loaded · {historyPagination.total} total</small></div>
        <div className="transaction-controls" aria-label="Filter transaction history">
          <input type="search" value={historySearch} onChange={event => setHistorySearch(event.target.value)} placeholder="Search reference, asset, hash, network or description…" aria-label="Search transactions"/>
          <select value={historyTypeFilter} onChange={event => setHistoryTypeFilter(event.target.value)} aria-label="Filter transaction type"><option value="all">All types</option><option value="received">Received</option><option value="sent">Sent</option><option value="deposit">Deposits</option><option value="withdraw">Withdrawals</option><option value="swap">Swaps</option></select>
          <select value={historyStatusFilter} onChange={event => setHistoryStatusFilter(event.target.value)} aria-label="Filter transaction status"><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="pending">Pending</option><option value="failed">Failed / reorged</option></select>
          <button type="button" className="secondary" onClick={() => { setHistorySearch(""); setHistoryTypeFilter("all"); setHistoryStatusFilter("all"); }}>Clear filters</button>
        </div>
        {historyBusy && historyTransactions.length === 0 ? <div className="live-chart-empty">Loading saved transaction history…</div> : visibleHistoryTransactions.length ? visibleHistoryTransactions.map((a,i) => <div role="button" tabIndex={0} className="transaction-row transaction-chain-row transaction-row-clickable" key={a.tx_hash || a.id || i} onClick={() => setFocusedTransaction?.(a)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setFocusedTransaction?.(a); } }} aria-label={"View transaction details for " + (a.type || "transaction")}>
          <span className="activity-icon">{String(a.type || "T").slice(0,1).toUpperCase()}</span>
          <div className="transaction-main"><b>{a.type}</b><small>{a.description}</small>{a.reference && <small>Reference: <code>{a.reference}</code></small>}{a.tx_hash && <code title={a.tx_hash}>{a.tx_hash}</code>}</div>
          <strong className={Number(a.raw_amount) >= 0 ? "positive" : "negative"}>{a.amount}</strong>
          <div className="transaction-meta">
            <span className={a.status === "confirmed" ? "positive" : a.status === "failed" || a.status === "reorged" ? "negative" : "neutral"}>{a.status || "recorded"}{a.confirmations ? ` • ${a.confirmations} confirmations` : ""}</span>
            {a.block_height ? <small>Block {a.block_height}</small> : null}
            {transactionExplorerUrl(a) ? <a href={transactionExplorerUrl(a)} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>View on explorer ↗</a> : null}
            {a.status === "reorged" ? <small className="negative">Chain reorganization detected — waiting for a replacement confirmation.</small> : null}
            {a.status === "failed" ? <small className="negative">On-chain execution failed. This record is not a confirmed transfer.</small> : null}
            {["pending","pending_review","broadcast_pending"].includes(a.status) && a.id ? <button className="secondary" onClick={event => { event.stopPropagation(); settleTransaction(a); }} disabled={syncBusy}>{a.status === "broadcast_pending" ? "Verify confirmation" : "Verify settlement"}</button> : null}
            <small>{a.time}</small>
          </div>
        </div>) : <div className="live-chart-empty">{historyError ? "Transaction history could not be loaded." : (historyTransactions.length ? "No transactions match these filters." : "No real wallet transactions recorded yet.")}</div>}
        {historyPagination.has_more && <div className="transaction-filter-bar"><span>More saved transactions are available.</span><button className="secondary" disabled={historyBusy} onClick={() => loadTransactionHistory({ offset: historyPagination.next_offset ?? historyTransactions.length, append: true })}>{historyBusy ? "Loading…" : "Load more transactions"}</button></div>}
      </article>
    </section>;
  }

  const refreshPortfolioBalances = async () => {
    const requestedWalletId = activeWalletContextRef.current;
    if (!accessToken || !requestedWalletId || syncBusy) return;
    const generation = ++portfolioRefreshGenerationRef.current;
    const isCurrentRefresh = () => generation === portfolioRefreshGenerationRef.current
      && requestedWalletId === activeWalletContextRef.current;
    setSyncBusy(true);
    setSyncMessage("");
    try {
      const headers = await walletAuthHeaders(accessToken);
      if (!isCurrentRefresh()) return;
      const { response, data } = await fetchPortfolioRefreshWithTimeout(
        apiBaseUrl + "/api/v1/wallet/refresh",
        { method: "POST", headers },
        "Portfolio balance refresh"
      );
      if (!isCurrentRefresh()) return;
      if (!response.ok) throw new Error(data.detail || "Wallet refresh failed.");
      const validated = validatePortfolioRefreshResponse(data, requestedWalletId);
      let refreshedWallet = validated.wallet;
      let refreshedAssets = validated.assets;
      let verifiedUpdates = validated.updates;
      try {
        const { response: priceResponse, data: priced } = await fetchPortfolioRefreshWithTimeout(
          apiBaseUrl + "/api/v1/prices/refresh",
          { method: "POST", headers },
          "Portfolio price refresh"
        );
        if (!isCurrentRefresh()) return;
        const pricedWalletId = String(priced?.wallet?.wallet_id || priced?.wallet?.id || "");
        if (priceResponse.ok && pricedWalletId === requestedWalletId && Array.isArray(priced.assets)) {
          refreshedWallet = priced.wallet;
          refreshedAssets = priced.assets;
        }
      } catch (priceError) {
        // Retain the authenticated wallet snapshot if the independent price provider is unavailable.
        if (isCurrentRefresh()) {
          setSyncMessage("Wallet balances refreshed, but market prices are unavailable: " + (priceError?.message || "price provider unavailable."));
        }
      }
      if (!isCurrentRefresh()) return;
      onWalletUpdated?.({ wallet: refreshedWallet, assets: refreshedAssets, updates: verifiedUpdates });
      if (Array.isArray(data.transactions)) onTransactionsUpdated?.(data.transactions);
      await refreshMarketPrices?.();
      if (!isCurrentRefresh()) return;
      const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
      const ignoredUpdates = Array.isArray(data.updates) ? data.updates.length - verifiedUpdates.length : 0;
      if (ignoredUpdates) warnings.push("Some chain updates did not match the returned wallet asset snapshot and were not marked synced.");
      setSyncMessage(warnings.length
        ? "Wallet balances refreshed with warnings: " + warnings.join(" • ")
        : "Mainnet and testnet balances refreshed separately from their configured networks.");
    } catch (error) {
      if (isCurrentRefresh()) setSyncMessage(error?.message || "Wallet balance sync failed.");
    } finally {
      if (generation === portfolioRefreshGenerationRef.current) setSyncBusy(false);
    }
  };

  if (active === "Portfolio") {
    const mainnetNetworks = ["bitcoin", "ethereum", "bnb", "polygon", "solana_mainnet"];
    const testnetNetworks = ["sepolia", "solana_devnet", "solana-devnet"];
    const testnetSymbols = ["BALMZ-SEP", "BALMZ-SOL-DEVNET", "SOL-DEVNET"];
    const mainnetAssets = assets.filter(item => mainnetNetworks.includes(String(item.network || "").toLowerCase()));
    const testnetAssets = assets.filter(item => testnetNetworks.includes(String(item.network || "").toLowerCase()) || testnetSymbols.includes(String(item.symbol || "").toUpperCase()));
    const classifiedSymbols = new Set([...mainnetAssets, ...testnetAssets].map(item => item.symbol));
    const unclassifiedAssets = assets.filter(item => !classifiedSymbols.has(item.symbol));
    const portfolioNetworkKey = item => {
      const network = String(item?.network || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
      const symbol = String(item?.symbol || "").trim().toUpperCase();
      return network && symbol ? network + ":" + symbol : "";
    };
    const hasNumericBalance = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
    const isNetworkBalanceSynced = item => Boolean(portfolioNetworkKey(item) && syncedBalanceNetworks.includes(portfolioNetworkKey(item)));
    return <section className="content feature-content portfolio-page">
    <div className="page-heading"><div><p className="eyebrow">ASSET MANAGEMENT / LIVE MARKET</p><h1>Portfolio</h1><p className="muted">Open any coin to view its individual trading card, quote, wallet balance and supported actions.</p></div><div className="page-actions"><button className="secondary" onClick={refreshPortfolioBalances} disabled={syncBusy}>{syncBusy ? "Syncing balances…" : "↻ Refresh wallet data"}</button><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div></div>
    <div className="balance-grid feature-balance"><article className="hero-card"><div className="card-top"><span>MAINNET AVAILABLE BALANCE</span></div><div className="hero-balance">{walletBalanceText || (wallet.valuation_complete === false || wallet.available_balance_usd == null ? "Valuation unavailable" : money(wallet.available_balance_usd))} <small>USD</small></div><div className="balance-meta"><span>Production networks only</span><b className="neutral">Verified USD quotes required</b></div></article><article className="stat-card"><span>Portfolio performance</span><strong>Not calculated</strong><small className="neutral">Profit and 24h portfolio change remain unavailable until reliable cost-basis and valuation history are connected.</small></article></div>
    <article className="panel assets-panel portfolio-network-panel">
      <div className="panel-head"><div><h2>Mainnet holdings</h2><span>Production balances only · Ethereum, BNB Chain, Polygon PoS, Bitcoin and Solana Mainnet</span></div></div>
      {mainnetAssets.length ? <div className="asset-list">{mainnetAssets.map(item => {
        const rawBalance = item.available_balance ?? item.balance;
        const balanceKnown = hasNumericBalance(rawBalance);
        const balanceSynced = isNetworkBalanceSynced(item);
        const quote = marketPrices[String(item.symbol || "").replace(/-BNB$/, "")];
        const quotePrice = Number(quote?.usd);
        const verifiedUsdValue = balanceSynced && balanceKnown && quote?.usd != null && Number.isFinite(quotePrice) && quotePrice > 0
          ? Number(rawBalance) * quotePrice : null;
        return <div className="asset-row" key={portfolioNetworkKey(item) || item.symbol}><AssetIcon symbol={item.symbol} fallback={item.icon || "•"} /><div className="asset-name"><b>{item.symbol}</b><small>{item.name} · {item.network_label || item.network}</small></div><div className="asset-balance"><b>{balanceKnown ? number(rawBalance) : "Unavailable"} {item.symbol}</b><small>{balanceSynced ? "Chain balance synced" : balanceKnown ? "Recorded balance · not chain-synced" : "Balance unavailable"}</small><small>{verifiedUsdValue == null ? "USD value unavailable" : "$" + money(verifiedUsdValue) + " · live quote"}</small></div></div>;
      })}</div> : <div className="live-chart-empty">No verified Mainnet balance has been returned yet. Connect a production public address and refresh wallet data.</div>}
    </article>
    <article className="panel assets-panel portfolio-network-panel">
      <div className="panel-head"><div><h2>Testnet balances</h2><span>Sepolia and Solana Devnet · excluded from Mainnet valuation</span></div></div>
      {testnetAssets.length ? <div className="asset-list">{testnetAssets.map(item => {
        const rawBalance = item.available_balance ?? item.balance;
        const balanceKnown = hasNumericBalance(rawBalance);
        const balanceSynced = isNetworkBalanceSynced(item);
        return <div className="asset-row" key={portfolioNetworkKey(item) || item.symbol}><AssetIcon symbol={item.symbol} fallback={item.icon || "•"} /><div className="asset-name"><b>{item.symbol}</b><small>{item.name} · {item.network_label || item.network || "Testnet"}</small></div><div className="asset-balance"><b>{balanceKnown ? number(rawBalance) : "Unavailable"} {item.symbol}</b><small>{balanceSynced ? "Testnet balance synced" : balanceKnown ? "Recorded testnet balance · not synced" : "Testnet balance unavailable"} · excluded from Mainnet USD value</small></div></div>;
      })}</div> : <div className="live-chart-empty">No Sepolia or Solana Devnet balances have been verified for this wallet.</div>}
    </article>
    {unclassifiedAssets.length > 0 && <article className="panel assets-panel portfolio-network-panel"><div className="panel-head"><div><h2>Network attribution pending</h2><span>These saved rows will not be merged into either network group until classified.</span></div></div><div className="asset-list">{unclassifiedAssets.map(item => <div className="asset-row" key={item.symbol}><AssetIcon symbol={item.symbol} fallback={item.icon || "•"} /><div className="asset-name"><b>{item.symbol}</b><small>{item.name} · Network not classified</small></div><div className="asset-balance"><b>{hasNumericBalance(item.available_balance ?? item.balance) ? number(item.available_balance ?? item.balance) : "Unavailable"} {item.symbol}</b><small>Recorded only · network sync and USD valuation withheld pending classification</small></div></div>)}</div></article>}
    {(walletBalanceCaption || unpricedAssets.length > 0) && <p className="coin-catalog-note portfolio-valuation-note" role="status">{walletBalanceCaption || ("No verified USD quote for: " + unpricedAssets.join(", "))}</p>}
    {(syncMessage || (walletRefreshMessage && walletRefreshMessage !== "Wallet data refreshed.")) && <div className="market-price-error" role="status">{syncMessage || walletRefreshMessage}</div>}
    <article className="panel market-prices-panel portfolio-market-panel"><div className="panel-head"><div><h2>Live market prices</h2><span>Live quotes for supported coins · refreshed automatically</span></div><button type="button" className="text-btn" onClick={refreshMarketPrices} disabled={marketPricesLoading}>{marketPricesLoading ? "Refreshing…" : "↻ Refresh prices"}</button></div>
      {marketPricesError && <div className="market-price-error" role="status">{marketPricesError}</div>}
      <div className="market-price-grid">{(walletCoinCatalog || []).map(c=>{const q=marketPrices?.[c.symbol]||{};const hasPrice=q.usd!=null&&Number.isFinite(Number(q.usd))&&Number(q.usd)>0;const delta=q.usd_24h_change;const ethReference=c.symbol==="BALMZ"&&Number(q.eth_reference_usd)>0;return <button type="button" className="market-price-item portfolio-market-coin" key={c.symbol} onClick={()=>setSelectedCoin?.(c.symbol)}><AssetIcon symbol={c.symbol} fallback={c.icon||"•"} /><span className="market-price-name"><b>{c.symbol}</b><small>{c.name}</small></span><span className="market-price-value"><b>{hasPrice?money(Number(q.usd)):((c.symbol==="BALMZ"||c.symbol==="BALMZ-SEP")?"Not listed":"Unavailable")}</b><small className={delta==null?"neutral":Number(delta)>=0?"positive":"negative"}>{delta==null?((c.symbol==="BALMZ"||c.symbol==="BALMZ-SEP")?"No verified quote":"24h change unavailable"):(Number(delta)>=0?"+":"")+Number(delta).toFixed(2)+"% · 24h"}</small>{ethReference?<small className="neutral">ETH reference: ${money(Number(q.eth_reference_usd))} · not BALMZ price</small>:c.symbol==="BALMZ"?<small className="neutral">Ethereum Mainnet contract and market listing required</small>:c.symbol==="BALMZ-SEP"?<small className="neutral">Sepolia testnet · no market price</small>:null}</span></button>})}</div>
      <p className="coin-catalog-note">{marketPricesUpdatedAt ? "Last updated " + new Date(marketPricesUpdatedAt).toLocaleTimeString() : "Waiting for the first successful market response."} · BALMZ remains unpriced until a verifiable market quote exists.</p>
    </article>
    <article className="panel assets-panel portfolio-assets-panel"><div className="panel-head"><div><h2>Coin trading cards</h2><span>{(walletCoinCatalog||[]).length} supported catalog entries · select a card to open its trading details</span></div></div>
      <div className="portfolio-coin-grid">{(walletCoinCatalog||[]).map(c=>{const held=assets.find(a=>a.symbol===c.symbol);const q=marketPrices?.[c.symbol]||{};const hasPrice=q.usd!=null&&Number.isFinite(Number(q.usd))&&Number(q.usd)>0;const delta=q.usd_24h_change;const heldBalanceRaw=held?.available_balance ?? held?.balance;const heldBalanceKnown=typeof heldBalanceRaw!=="boolean"&&heldBalanceRaw!==null&&heldBalanceRaw!==undefined&&heldBalanceRaw!==""&&Number.isFinite(Number(heldBalanceRaw));const heldBalance=heldBalanceKnown?Number(heldBalanceRaw):null;const balanceSynced=Boolean(held&&portfolioNetworkKey(held)&&syncedBalanceNetworks.includes(portfolioNetworkKey(held)));const hasStoredBalance=heldBalanceKnown&&heldBalance>0||Number(held?.reserved_balance||0)>0;const balanceLabel=balanceSynced&&heldBalanceKnown?number(heldBalance)+" "+c.symbol:hasStoredBalance&&heldBalanceKnown?number(heldBalance)+" "+c.symbol+" · recorded, not synced":heldBalanceKnown?number(heldBalance)+" "+c.symbol+" · recorded, not synced":"Unavailable / not synced";return <button type="button" className="portfolio-coin-card" key={c.symbol} onClick={()=>setSelectedCoin?.(c.symbol)}><div className="portfolio-coin-top"><AssetIcon symbol={c.symbol} fallback={c.icon||"•"} /><span className="portfolio-coin-network">{held?.network_label || c.status || "Supported asset"}</span></div><div className="portfolio-coin-title"><b>{c.name}</b><span>{c.symbol}</span></div><div className="portfolio-coin-price">{hasPrice?money(Number(q.usd)):c.symbol==="BALMZ"?"Not listed":"Price unavailable"}<small>{hasPrice?"USD spot price":"Verified quote not available"}</small></div><div className="portfolio-coin-meta"><span>Balance</span><b>{balanceLabel}</b></div><div className="portfolio-coin-meta"><span>24h</span><b className={delta==null?"neutral":Number(delta)>=0?"positive":"negative"}>{delta==null?"—":(Number(delta)>=0?"+":"")+Number(delta).toFixed(2)+"%"}</b></div><span className="portfolio-open-card">Open trading card →</span></button>})}</div>
    </article>
  </section>;
  }
  if (active === "Markets") {
    const marketRows = (walletCoinCatalog || []).map(item => {
      const quote = marketPrices?.[item.symbol] || {};
      const price = Number(quote.usd);
      const change = Number(quote.usd_24h_change);
      const hasPrice = quote.usd !== null && quote.usd !== undefined && Number.isFinite(price) && price > 0;
      return { ...item, price: hasPrice ? price : null, change: Number.isFinite(change) ? change : null, source: quote.source || (hasPrice ? "CoinGecko" : null), listed: quote.listed === true };
    }).filter(item => {
      const term = marketSearch.trim().toLowerCase();
      return !term || item.symbol.toLowerCase().includes(term) || String(item.name || "").toLowerCase().includes(term);
    }).sort((a, b) => {
      if (a.price != null && b.price == null) return -1;
      if (a.price == null && b.price != null) return 1;
      return a.symbol.localeCompare(b.symbol);
    });
    return <section className="content feature-content market-page">
      <div className="page-heading">
        <div><p className="eyebrow">DISCOVER / LIVE MARKET DATA</p><h1>Markets</h1><p className="muted">Explore supported assets using available market-provider quotes. Prices are informational and do not execute trades.</p></div>
        <div className="page-actions"><button type="button" className="secondary" onClick={() => refreshMarketPrices?.()} disabled={marketPricesLoading}>{marketPricesLoading ? "Refreshing quotes…" : "↻ Refresh markets"}</button><button type="button" className="secondary" onClick={() => setActive("Portfolio")}>Open portfolio →</button></div>
      </div>
      <article className="panel market-toolbar">
        <label className="market-search-label" htmlFor="market-search">Search assets</label>
        <input id="market-search" type="search" value={marketSearch} onChange={event => setMarketSearch(event.target.value)} placeholder="Search by name or symbol…"/>
        <div className="market-provider-status" role="status">
          <span className={marketPricesError ? "market-status-dot is-error" : marketPricesLoading ? "market-status-dot is-loading" : "market-status-dot"} />
          {marketPricesError ? "Market provider reported an issue. Some quotes may be unavailable." : marketPricesUpdatedAt ? "Last quote update: " + new Date(marketPricesUpdatedAt).toLocaleString() : marketPricesLoading ? "Loading market quotes…" : "Quote update time unavailable"}
        </div>
        {marketPricesError && <p className="market-error">{marketPricesError}</p>}
      </article>
      <article className="panel market-table-panel">
        <div className="panel-head"><div><h2>Supported assets</h2><span>{marketRows.length} matching assets · sorted by quote availability</span></div></div>
        {marketRows.length ? <div className="market-table-wrap"><table className="market-table">
          <thead><tr><th>Asset</th><th>Price (USD)</th><th>24h change</th><th>Quote status</th><th> </th></tr></thead>
          <tbody>{marketRows.map(item => <tr key={item.symbol}>
            <td><div className="market-asset"><AssetIcon symbol={item.symbol} fallback={item.icon || "•"}/><span><b>{item.name || item.symbol}</b><small>{item.symbol} · {item.status || "Network not classified"}</small></span></div></td>
            <td className="market-price">{item.price == null ? "Unavailable" : "$" + money(item.price)}</td>
            <td className={item.change == null ? "neutral" : item.change >= 0 ? "positive" : "negative"}>{item.change == null ? "—" : (item.change >= 0 ? "+" : "") + item.change.toFixed(2) + "%"}</td>
            <td><span className={item.price == null ? "market-quote-badge is-muted" : "market-quote-badge is-live"}>{item.price == null ? (item.symbol.startsWith("BALMZ") ? "Not listed / unpriced" : "Quote unavailable") : "Quote available"}</span></td>
            <td><button type="button" className="text-btn" onClick={() => { setSelectedCoin?.(item.symbol); setActive("Dashboard"); }}>View asset →</button></td>
          </tr>)}</tbody>
        </table></div> : <div className="live-chart-empty">No supported assets match “{marketSearch}”. Try another name or symbol.</div>}
        <p className="market-disclaimer">Market quotes can change, be delayed, or be unavailable. A listed asset is not proof that this wallet holds it. Wallet balances and valuations are shown separately in Portfolio and are never inferred from market prices.</p>
      </article>
    </section>;
  }

  if (active === "Staking" || active === "NFTs") {
    return <section className="content feature-content">
      <div className="page-heading">
        <div><p className="eyebrow">ASSET MANAGEMENT</p><h1>{active}</h1><p className="muted">This feature is not enabled for this wallet yet.</p></div>
        <button className="secondary" onClick={() => setActive("Dashboard")}>← Dashboard</button>
      </div>
      <article className="panel action-panel">
        <div className="wallet-network-check is-warning" role="status">
          <span>!</span>
          <div>
            <b>{active} is currently unavailable</b>
            <small>{active === "Staking"
              ? "No verified staking provider, supported pool, reward calculation, or withdrawal workflow is connected. No assets are staked and no rewards are being reported."
              : "No verified NFT ownership indexer or collection metadata source is connected. This page will not display ordinary token balances as NFTs."}</small>
          </div>
        </div>
        <p className="muted">Your wallet balances and transaction history are unchanged. Do not send assets to a staking or NFT address based on this page.</p>
        <button className="primary" onClick={() => setActive("Portfolio")}>View verified portfolio →</button>
      </article>
    </section>;
  }

  if (active === "Verify Contract") {
    const verify=async()=>{setToolBusy(true);setMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/contracts/verify",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({address:destination.trim(),network})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Contract check failed.");setMessage(d.contract?"Contract bytecode detected on "+d.network+". Etherscan source code verification: "+(d.source_verified?"VERIFIED":"not verified")+(d.explorer_source?.contract_name?" · "+d.explorer_source.contract_name:"")+(d.explorer_source?.status==="unavailable"?" · explorer lookup unavailable":d.explorer_source?.status==="not_configured"?" · Etherscan key not configured":"")+". "+(d.note||""):"No contract bytecode detected on "+d.network+". "+(d.note||""));}catch(e){setMessage(e.message||"Contract check failed.");}finally{setToolBusy(false);}};
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">TOOLS</p><h1>Verify Contract</h1><p className="muted">Check deployed bytecode on Ethereum, BNB Chain, or Ethereum Sepolia testnet.</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div><article className="panel action-panel"><label>Network<select value={network} onChange={e=>setNetwork(e.target.value)}><option value="ethereum">Ethereum Mainnet</option><option value="bnb">BNB Chain</option><option value="sepolia">Ethereum Sepolia (testnet)</option><option value="polygon">Polygon PoS Mainnet</option></select></label><label>Contract address<input value={destination} onChange={e=>setDestination(e.target.value)} placeholder="0x…"/></label>{message&&<div className={message.toLowerCase().includes("detected")&&!message.toLowerCase().includes("no contract")?"feature-success":"feature-error"} role="status">{message}</div>}<button className="primary feature-submit" disabled={toolBusy||!/^0x[0-9a-fA-F]{40}$/.test(destination.trim())} onClick={verify}>{toolBusy?"Checking…":"Check deployed bytecode →"}</button><div className="security-note">This checks deployed bytecode and, when the backend Etherscan API V2 key is configured, whether explorer source code is verified. A verified source listing does not audit the contract, prove ownership, or certify safety. Etherscan checks are read-only. Sepolia is a test network.</div></article></section>;
  }

  if (active === "Address Book") {
    const loadBook=async()=>{setToolBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/address-book",{headers:{Authorization:"Bearer "+accessToken}});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to load address book.");setToolItems(d.entries||[]);}catch(e){setMessage(e.message);}finally{setToolBusy(false);}};
    const addBook=async()=>{setToolBusy(true);setMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/address-book",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({label:note,address:destination,network,notes:""})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to save address.");setDestination("");setNote("");setMessage("Address saved.");await loadBook();}catch(e){setMessage(e.message);}finally{setToolBusy(false);}};
    const removeBook=async id=>{const entry=toolItems.find(item=>item.id===id);if(!window.confirm("Remove "+(entry?.label||"this saved address")+" from this wallet’s address book? This cannot be undone."))return;setToolBusy(true);try{const r=await fetch(apiBaseUrl+"/api/v1/address-book/delete",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({id})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to remove address.");setMessage("Address removed.");await loadBook();}catch(e){setMessage(e.message);}finally{setToolBusy(false);}};
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">TOOLS</p><h1>Address Book</h1><p className="muted">Save trusted destination addresses for this wallet.</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div>
      <div className="feature-grid"><article className="panel action-panel"><h2>Add address</h2><label>Network<select value={network} onChange={e=>setNetwork(e.target.value)}><option value="ethereum">Ethereum</option><option value="bnb">BNB Chain</option><option value="bitcoin">Bitcoin</option></select></label><label>Address<input value={destination} onChange={e=>setDestination(e.target.value)} placeholder="Wallet address"/></label><label>Label<input value={note} onChange={e=>setNote(e.target.value)} placeholder="My exchange"/></label>{message&&<div className="feature-success">{message}</div>}<button className="primary feature-submit" disabled={toolBusy||!destination.trim()||!note.trim()} onClick={addBook}>{toolBusy?"Saving…":"Save address →"}</button></article>
      <article className="panel tool-panel"><div className="panel-head"><div><h2>Saved addresses</h2><span>Private to this wallet</span></div><button className="secondary" onClick={loadBook}>↻ Refresh</button></div>{toolItems.length?toolItems.map(a=><div className="tool-row" key={a.id}><div><b>{a.label}</b><small>{a.network}</small></div><code>{a.address}</code><button className="secondary" onClick={()=>removeBook(a.id)}>Remove</button></div>):<div className="live-chart-empty">No saved addresses loaded.</div>}</article></div></section>;
  }

  if (active === "Request Center") {
    const loadRequests=async()=>{setRequestBusy(true);setRequestError("");try{const r=await fetch(apiBaseUrl+"/api/v1/request-center",{headers:{Authorization:"Bearer "+accessToken}});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to load requests.");setRequestItems(Array.isArray(d.requests)?d.requests:[]);}catch(e){setRequestError(e.message||"Unable to load requests.");}finally{setRequestBusy(false);}};
    const createRequest=async()=>{setToolBusy(true);setMessage("");try{const r=await fetch(apiBaseUrl+"/api/v1/request-center",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({kind:"support",title:destination,details:note})});const d=await r.json();if(!r.ok)throw new Error(d.detail||"Unable to create request.");setDestination("");setNote("");setMessage("Request created.");await loadRequests();}catch(e){setMessage(e.message);}finally{setToolBusy(false);}};
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">TOOLS</p><h1>Request Center</h1><p className="muted">Create and track database-backed support requests.</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div>
      <div className="feature-grid"><article className="panel action-panel"><h2>New request</h2><label>Title<input value={destination} onChange={e=>setDestination(e.target.value)} maxLength="120" placeholder="Request title"/></label><label>Details<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength="1000" placeholder="Describe what you need"/></label>{message&&<div className="feature-success">{message}</div>}<button className="primary feature-submit" disabled={toolBusy||!destination.trim()} onClick={createRequest}>{toolBusy?"Saving…":"Create request →"}</button></article>
      <article className="panel tool-panel"><div className="panel-head"><div><h2>My requests</h2><span>Real records for this wallet</span></div><button className="secondary" onClick={loadRequests} disabled={requestBusy}>{requestBusy?"Loading…":"↻ Refresh"}</button></div>{requestError&&<div role="status" className="feature-error">{requestError}</div>}{requestItems.length?requestItems.map(r=><div className="tool-row" key={r.id} style={{ alignItems: "center" }}><div style={{ flex: 1, minWidth: 0 }}><b>{r.title}</b><small>{r.kind} • {r.status}</small><small>{r.created_at ? new Date(r.created_at).toLocaleString() : "Date unavailable"}</small></div><code>{r.id}</code><button type="button" className="secondary" aria-expanded={selectedRequest?.id === r.id} onClick={()=>setSelectedRequest(current=>current?.id===r.id?null:r)}>{selectedRequest?.id===r.id?"Close details":"View details"}</button></div>):<div className="live-chart-empty">{requestBusy ? "Loading your saved requests…" : requestError ? "Requests could not be loaded. Retry to check again." : "No requests have been created yet."}</div>}{selectedRequest && <article className="panel action-panel" aria-live="polite"><div className="panel-head"><div><p className="feature-kicker">REQUEST DETAILS</p><h2>{selectedRequest.title}</h2></div><span className="neutral">{selectedRequest.status}</span></div><div className="tool-row"><div><b>Request ID</b></div><code>{selectedRequest.id}</code></div><div className="tool-row"><div><b>Type</b></div><strong>{selectedRequest.kind}</strong></div><div className="tool-row"><div><b>Created</b></div><strong>{selectedRequest.created_at ? new Date(selectedRequest.created_at).toLocaleString() : "Unavailable"}</strong></div><div className="tool-row"><div><b>Last updated</b></div><strong>{selectedRequest.updated_at ? new Date(selectedRequest.updated_at).toLocaleString() : "Unavailable"}</strong></div><div><b>Full details</b><p className="muted" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{selectedRequest.details || "No additional details were saved with this request."}</p></div></article>}</article></div></section>;
  }

  if (active === "Profile") {
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">ACCOUNT</p><h1>Profile</h1><p className="muted">Your authenticated World Wallet AI account and active wallet identity.</p></div><button className="secondary" onClick={()=>setActive("Wallets")}>Manage wallets →</button></div>
      <article className="panel action-panel"><div className="panel-head"><div><h2>Account details</h2><span>Read-only identity sourced from the signed-in session</span></div></div>
        <div className="tool-list">
          <div className="tool-row"><div><b>Display name</b><small>Account profile</small></div><strong>{accountName||"Not provided"}</strong></div>
          <div className="tool-row"><div><b>Email address</b><small>Authenticated identity</small></div><strong>{accountEmail||"Unavailable"}</strong></div>
          <div className="tool-row"><div><b>Account ID</b><small>Internal identifier · do not share publicly</small></div><code>{accountUserId||"Unavailable"}</code></div>
          <div className="tool-row"><div><b>Active wallet ID</b><small>11-digit public wallet reference</small></div><strong>{wallet?.wallet_number||"Not assigned"}</strong></div>
          <div className="tool-row"><div><b>Wallet name</b><small>Currently selected wallet</small></div><strong>{wallet?.name||"Primary wallet"}</strong></div>
        </div>
        <div className="security-note">Profile values are read-only here. Recovery phrases, private keys, passwords and one-time codes are never displayed on this page.</div>
      </article>
      <article className="panel action-panel"><h2>Account tools</h2><div className="page-actions"><button className="secondary" onClick={()=>setActive("API Keys")}>API keys</button><button className="secondary" onClick={()=>setActive("Wallet Safety")}>Wallet safety</button><button className="secondary" onClick={()=>setActive("Support Center")}>Contact support</button></div></article>
    </section>;
  }

  if (active === "Etherscan API Test") {
    const runEtherscanProviderTest = async () => {
      setEtherscanProviderTestBusy(true);
      setEtherscanProviderTest(null);
      setEtherscanProviderTestError("");
      try {
        const response = await fetch(apiBaseUrl + "/api/v1/admin/etherscan-provider/test", {
          method: "POST",
          headers: { Authorization: "Bearer " + accessToken },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Etherscan API connectivity test failed.");
        setEtherscanProviderTest(data);
      } catch (error) {
        setEtherscanProviderTestError(error.message || "Etherscan API connectivity test failed.");
      } finally {
        setEtherscanProviderTestBusy(false);
      }
    };
    const networkNames = {
      ethereum: "Ethereum Mainnet",
      bnb: "BNB Chain Mainnet",
      sepolia: "Ethereum Sepolia",
      polygon: "Polygon PoS Mainnet",
    };
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">RESTRICTED ADMINISTRATION / PROVIDER HEALTH</p><h1>Etherscan API Test</h1><p className="muted">Verify backend Etherscan API V2 access across supported EVM networks.</p></div><button className="secondary" onClick={() => setActive("System Settings")}>← System Settings</button></div>
      <article className="panel action-panel">
        <div className="panel-head"><div><h2>Etherscan API V2 connectivity</h2><span>Owner-only, read-only provider checks · no customer wallet is queried</span></div><button className="secondary" disabled={etherscanProviderTestBusy} onClick={runEtherscanProviderTest}>{etherscanProviderTestBusy ? "Testing…" : "Test Etherscan API"}</button></div>
        {etherscanProviderTestError && <div className="feature-error" role="alert">{etherscanProviderTestError}</div>}
        {etherscanProviderTest && <>
          <div className={etherscanProviderTest.success ? "feature-success" : "feature-error"} role="status">{etherscanProviderTest.success ? "Etherscan API V2 is responding on all tested networks." : "One or more Etherscan API V2 checks did not pass."}</div>
          <div className="tool-list">{etherscanProviderTest.results?.map(item => <div className="tool-row" key={item.network}><div><b>{networkNames[item.network] || item.network}</b><small>Chain ID {item.chain_id} · {item.message}</small></div><strong className={item.ok ? "positive" : "neutral"}>{item.ok ? "Connected" : "Check needed"}</strong></div>)}</div>
          <small className="muted">Tested {etherscanProviderTest.tested_at ? new Date(etherscanProviderTest.tested_at).toLocaleString() : "just now"} · {etherscanProviderTest.notice}</small>
        </>}
        <div className="security-note">The API key stays on the backend and is never returned to the browser. This check uses a fixed public probe address; it does not read customer wallets, sign messages, broadcast transactions, deploy contracts or change balances.</div>
      </article>
    </section>;
  }

  if (["Admin Editor","User Management","System Settings","Logs & Activity","Role Management"].includes(active)) {
    const reloadUsers = async () => {
      setAdminBusy(true);setAdminError("");
      try {
        const response=await fetch(apiBaseUrl+"/api/v1/admin/users?q="+encodeURIComponent(adminSearch.trim()),{headers:{Authorization:"Bearer "+accessToken},cache:"no-store"});
        const data=await response.json();if(!response.ok)throw new Error(data.detail||"User list could not be loaded.");setAdminData(data);
      } catch(error) { setAdminError(error.message||"User list could not be loaded."); }
      finally { setAdminBusy(false); }
    };
    const saveAnnouncement = async () => {
      setAdminSaveBusy(true);setAdminSaveMessage("");setAdminError("");
      try {
        const response=await fetch(apiBaseUrl+"/api/v1/admin/announcement",{method:"PUT",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({title:announcementTitle,body:announcementBody,enabled:announcementEnabled})});
        const data=await response.json();if(!response.ok)throw new Error(data.detail||"Announcement could not be saved.");
        setAdminData({announcement:data.announcement});setAdminSaveMessage("Dashboard announcement saved.");
      } catch(error) { setAdminError(error.message||"Announcement could not be saved."); }
      finally { setAdminSaveBusy(false); }
    };
    const heading = active === "Admin Editor" ? "Dashboard announcement editor" : active;
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">RESTRICTED ADMINISTRATION</p><h1>{heading}</h1><p className="muted">Every data endpoint verifies the configured owner account on the backend.</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div>
      {adminBusy&&<div className="feature-loading" role="status">Loading authorized admin data…</div>}
      {adminError&&<div className="feature-error" role="alert">{adminError}</div>}
      {active==="Admin Editor"&&<article className="panel action-panel"><div className="panel-head"><div><h2>Dashboard announcement</h2><span>Publish a short notice to signed-in wallet dashboards</span></div></div>
        <label>Title<input value={announcementTitle} maxLength={120} onChange={event=>setAnnouncementTitle(event.target.value)} placeholder="Service notice"/></label>
        <label>Message<textarea value={announcementBody} maxLength={600} rows={4} onChange={event=>setAnnouncementBody(event.target.value)} placeholder="Write a factual update for wallet users."/></label>
        <label className="checkbox-label"><input type="checkbox" checked={announcementEnabled} onChange={event=>setAnnouncementEnabled(event.target.checked)}/> Show this announcement on the dashboard</label>
        {adminSaveMessage&&<div className="feature-success" role="status">{adminSaveMessage}</div>}
        <button className="primary feature-submit" disabled={adminSaveBusy||(announcementEnabled&&(!announcementTitle.trim()||!announcementBody.trim()))} onClick={saveAnnouncement}>{adminSaveBusy?"Saving…":"Save announcement"}</button>
        <p className="security-note">Saving only changes the dashboard announcement. It does not change wallet balances, network configuration, payments or transaction permissions.</p>
      </article>}
      {active==="User Management"&&<article className="panel action-panel"><div className="panel-head"><div><h2>Registered accounts</h2><span>{adminData?.total??"—"} account record(s) · read-only to protect customer data</span></div></div>
        <div className="inline-form"><input value={adminSearch} onChange={event=>setAdminSearch(event.target.value)} placeholder="Search name or email"/><button className="secondary" disabled={adminBusy} onClick={reloadUsers}>Search</button></div>
        {adminData?.users?.length?<div className="tool-list">{adminData.users.map(item=><div className="tool-row" key={item.id}><div><b>{item.name||"Unnamed account"}</b><small>{item.email}</small><small>{item.created_at?new Date(item.created_at).toLocaleDateString():"Creation date unavailable"}</small></div><strong>{item.wallet_count} wallet(s)</strong></div>)}</div>:!adminBusy&&!adminError?<div className="live-chart-empty">No matching account records.</div>:null}
        <p className="security-note">Account deletion, suspension, password reset and balance editing are not exposed here. Administrative access cannot be used to alter customer wallets or ledgers.</p>
      </article>}
      {active==="System Settings"&&<article className="panel action-panel"><div className="panel-head"><div><h2>Backend configuration health</h2><span>Presence checks only · secret values are never returned</span></div></div>
        {adminData?.checks?.length?<div className="tool-list">{adminData.checks.map(item=><div className="tool-row" key={item.key}><div><b>{item.key}</b></div><strong className={item.configured?"positive":"neutral"}>{item.configured?"Configured":"Not configured"}</strong></div>)}</div>:null}
        <div className="panel-head" style={{marginTop:22}}><div><h2>Alchemy NFT API connectivity</h2><span>Live, read-only checks against Ethereum and BNB Mainnet</span></div><button className="secondary" disabled={nftProviderTestBusy} onClick={async()=>{
          setNftProviderTestBusy(true);setNftProviderTest(null);setNftProviderTestError("");
          try {
            const response=await fetch(apiBaseUrl+"/api/v1/admin/nft-provider/test",{method:"POST",headers:{Authorization:"Bearer "+accessToken}});
            const data=await response.json();if(!response.ok)throw new Error(data.detail||"Alchemy connectivity test failed.");
            setNftProviderTest(data);
          } catch(error) { setNftProviderTestError(error.message||"Alchemy connectivity test failed."); }
          finally { setNftProviderTestBusy(false); }
        }}>{nftProviderTestBusy?"Testing…":"Test Alchemy API"}</button></div>
        {nftProviderTestError&&<div className="feature-error" role="alert">{nftProviderTestError}</div>}
        {nftProviderTest&&<><div className={nftProviderTest.success?"feature-success":"feature-error"} role="status">{nftProviderTest.success?"Alchemy NFT API is responding on both supported wallet networks.":"One or more Alchemy NFT API checks did not pass."}</div>
          <div className="tool-list">{nftProviderTest.results?.map(item=><div className="tool-row" key={item.network}><div><b>{item.network==="eth-mainnet"?"Ethereum Mainnet":"BNB Chain Mainnet"}</b><small>{item.message}{item.ok?" · probe items: "+item.probe_items:""}</small></div><strong className={item.ok?"positive":"neutral"}>{item.ok?"Connected":"Check needed"}</strong></div>)}</div>
          <small className="muted">Tested {nftProviderTest.tested_at?new Date(nftProviderTest.tested_at).toLocaleString():"just now"} · {nftProviderTest.notice}</small>
        </>}
        <div className="panel-head" style={{marginTop:22}}><div><h2>Etherscan API V2 connectivity</h2><span>Read-only API key checks for Ethereum, BNB Chain, Sepolia, and Polygon PoS</span></div><button className="secondary" disabled={etherscanProviderTestBusy} onClick={async()=>{
          setEtherscanProviderTestBusy(true);setEtherscanProviderTest(null);setEtherscanProviderTestError("");
          try {
            const response=await fetch(apiBaseUrl+"/api/v1/admin/etherscan-provider/test",{method:"POST",headers:{Authorization:"Bearer "+accessToken}});
            const data=await response.json();if(!response.ok)throw new Error(data.detail||"Etherscan API connectivity test failed.");
            setEtherscanProviderTest(data);
          } catch(error) { setEtherscanProviderTestError(error.message||"Etherscan API connectivity test failed."); }
          finally { setEtherscanProviderTestBusy(false); }
        }}>{etherscanProviderTestBusy?"Testing…":"Test Etherscan API"}</button></div>
        {etherscanProviderTestError&&<div className="feature-error" role="alert">{etherscanProviderTestError}</div>}
        {etherscanProviderTest&&<><div className={etherscanProviderTest.success?"feature-success":"feature-error"} role="status">{etherscanProviderTest.success?"Etherscan API V2 is responding on all configured EVM networks.":"One or more Etherscan API V2 checks did not pass."}</div>
          <div className="tool-list">{etherscanProviderTest.results?.map(item=><div className="tool-row" key={item.network}><div><b>{item.network==="ethereum"?"Ethereum Mainnet":item.network==="bnb"?"BNB Chain Mainnet":item.network==="sepolia"?"Ethereum Sepolia":item.network==="polygon"?"Polygon PoS Mainnet":"Unknown network"}</b><small>Chain ID {item.chain_id} · {item.message}</small></div><strong className={item.ok?"positive":"neutral"}>{item.ok?"Connected":"Check needed"}</strong></div>)}</div>
          <small className="muted">Tested {etherscanProviderTest.tested_at?new Date(etherscanProviderTest.tested_at).toLocaleString():"just now"} · {etherscanProviderTest.notice}</small>
        </>}
        <div className="security-note">Etherscan is a read-only explorer provider. Its API key remains on the backend and is never returned to this page. It cannot sign wallet transactions, authorize deploys, or pay gas.</div>
        <div className="security-note">Payments: disabled. Transaction broadcast: {adminData?.transaction_broadcast||"external wallet only"}. Configuration changes still belong in Render. This button checks provider connectivity only; it does not read a customer wallet, modify assets or approve transactions.</div>
      </article>}
      {active==="Logs & Activity"&&<>
      <article className="panel action-panel"><div className="panel-head"><div><h2>Wallet operations audit</h2><span>Wallet creation, address ownership, transaction references and settlement events</span></div><button className="secondary" onClick={loadAdminWalletAudit} disabled={walletAuditBusy}>{walletAuditBusy ? "Loading…" : "↻ Refresh"}</button></div>
        {walletAuditError&&<div role="alert" className="feature-error">{walletAuditError}</div>}
        {walletAuditData?.events?.length?<div className="tool-list">{walletAuditData.events.map(item=><div className="tool-row" key={item.id}>
          <div><b>{item.action}</b><small>{item.actor_email} · Wallet {item.wallet_number} · {item.created_at?new Date(item.created_at).toLocaleString():"Time unavailable"}</small>
            <small>{item.resource}{item.resource_id?" · "+item.resource_id:""}{item.network?" · "+item.network:""}</small>
            {item.reference&&<small>Reference: <code>{item.reference}</code></small>}
            {item.details&&<small>{JSON.stringify(item.details)}</small>}
          </div>
        </div>)}</div>:!walletAuditBusy&&!walletAuditError?<div className="live-chart-empty">No wallet audit events have been recorded yet.</div>:null}
        <p className="security-note">Audit events are written with the wallet operation in the same database transaction. Sensitive signing credentials are excluded. This view is read-only.</p>
      </article>
      <article className="panel action-panel"><div className="panel-head"><div><h2>Administrative audit events</h2><span>Admin-console reads and announcement changes</span></div></div>
        {adminData?.events?.length?<div className="tool-list">{adminData.events.map(item=><div className="tool-row" key={item.id}><div><b>{item.action}</b><small>{item.actor_email} · {item.created_at?new Date(item.created_at).toLocaleString():"Time unavailable"}</small><small>{item.details}</small></div></div>)}</div>:!adminBusy&&!adminError?<div className="live-chart-empty">No administrative audit events have been recorded yet.</div>:null}
        <p className="security-note">This view is an administrative audit trail, not a full raw server log stream. Render runtime and deployment logs remain in the Render Dashboard.</p>
      </article>
      </>}
      {active==="Role Management"&&<article className="panel action-panel"><div className="panel-head"><div><h2>Authorization policy</h2><span>Server-enforced owner access model</span></div></div>
        <div className="tool-list">{(adminData?.roles||[]).map(item=><div className="tool-row" key={item.name}><div><b>{item.name}</b><small>{item.description}</small></div><strong>{item.source}</strong></div>)}</div>
        <div className="security-note">{adminData?.notice||"Role assignment is read-only until a persistent RBAC system is implemented."}</div>
        <p className="muted">Configured owner: {adminData?.owner_email||"Not available"} · Editable assignments: {adminData?.assignments_editable?"Yes":"No"}</p>
      </article>}
    </section>;
  }

  if (active === "NFTs") {
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">ON-CHAIN COLLECTIBLES</p><h1>NFTs</h1><p className="muted">Read-only NFTs owned by the active wallet.</p></div><button className="secondary" onClick={()=>setNftRefresh(value=>value+1)} disabled={nftBusy}>↻ Refresh</button></div>
      <article className="panel action-panel"><div className="inline-form"><label>Network<select value={nftNetwork} onChange={event=>setNftNetwork(event.target.value)}><option value="ethereum">Ethereum Mainnet</option><option value="bnb">BNB Chain Mainnet</option></select></label><button className="secondary" onClick={()=>setActive("Wallets")}>Manage wallet addresses</button></div>
        {nftBusy&&<div className="feature-loading" role="status">Loading NFTs from the read-only provider…</div>}
        {nftError&&<div className="feature-error" role="alert">{nftError}</div>}
        {nftData&&<><div className="panel-head"><div><h2>{nftData.nft_count} NFT(s) found</h2><span>{nftData.network} · {nftData.source}</span></div></div>
          {nftData.nfts?.length?<div className="feature-grid">{nftData.nfts.map((item,index)=><article className="panel action-panel" key={item.contract_address+":"+item.token_id+":"+index}>{item.image_url?<img src={item.image_url} alt={item.name} loading="lazy" style={{width:"100%",maxHeight:220,objectFit:"contain",borderRadius:12}}/>:<div className="feature-icon">◇</div>}<h3>{item.name}</h3><p>{item.collection||"Unlabelled collection"} · Token #{item.token_id||"unknown"}</p><small>{item.contract_address}</small></article>)}</div>:<div className="live-chart-empty">The provider returned no NFTs for this address and network.</div>}
          <p className="security-note">{nftData.notice}</p>
        </>}
      </article>
    </section>;
  }

  if (active === "Token Mining") {
    return <section className="content feature-content mining-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORLD WALLET AI / BALMZ ECOSYSTEM</p>
          <h1>BALMZ Token Mining</h1>
          <p className="muted">A transparent home for the upcoming BALMZ community rewards programme.</p>
        </div>
        <button className="secondary" onClick={() => setActive("BALMZ Presale")}>Explore BALMZ →</button>
      </div>

      <article className="panel action-panel mining-hero">
        <div className="mining-hero-copy">
          <span className="feature-kicker">COMMUNITY REWARDS · PRE-LAUNCH</span>
          <h2>Be ready for the first verified BALMZ mining campaign.</h2>
          <p>World Wallet AI is preparing a wallet-first place for official BALMZ participation and rewards information. Campaign rules, eligibility, supported networks, token allocations and claim mechanics will be published only after they are confirmed and independently verifiable.</p>
          <div className="mining-status-line"><span className="mining-status-dot" aria-hidden="true"></span><b>Pre-launch</b><span>Registration of interest is open</span></div>
        </div>
        <div className="mining-hero-mark" aria-hidden="true"><span>⛏</span><b>BALMZ</b><small>MINING HUB</small></div>
      </article>

      <div className="feature-grid mining-status-grid">
        <article className="panel action-panel mining-status-card"><small>PROGRAMME STATUS</small><strong>Pre-launch</strong><span>No active mining round is currently running.</span></article>
        <article className="panel action-panel mining-status-card"><small>MINING RATE</small><strong>Not published</strong><span>No verified hash rate or earning rate is available yet.</span></article>
        <article className="panel action-panel mining-status-card"><small>REWARD CLAIMS</small><strong>Not enabled</strong><span>No claimable BALMZ rewards are being represented.</span></article>
      </div>

      <article className="panel action-panel mining-interest-panel">
        <div className="panel-head">
          <div><h2>Join the BALMZ mining early-access list</h2><span>Your registration is linked to your signed-in wallet account.</span></div>
          <span className="mining-interest-badge">FREE TO REGISTER</span>
        </div>
        {miningLoadBusy && <div className="feature-loading" role="status">Checking your registration…</div>}
        {miningError && <div className="feature-error" role="alert">{miningError}</div>}
        {miningInterest ? (
          <div className="mining-registered" role="status">
            <span className="mining-registered-icon">✓</span>
            <div><b>Your interest is registered</b><p>Your early-access request is saved in Request Center for this wallet. You can review its status there.</p><small>Request status: {miningInterest.status || "open"} · Registered {miningInterest.created_at ? new Date(miningInterest.created_at).toLocaleString() : "successfully"}</small></div>
            <button className="secondary" onClick={() => setActive("Request Center")}>View request →</button>
          </div>
        ) : (
          <>
            <p>Register once to record your interest in future BALMZ mining announcements and campaign information. This does not activate mining, reserve tokens, guarantee eligibility or promise rewards.</p>
            {miningMessage && <div className="feature-success" role="status">{miningMessage}</div>}
            <button className="primary feature-submit" disabled={miningBusy || miningLoadBusy || Boolean(miningError)} onClick={async () => {
              setMiningBusy(true);setMiningMessage("");setMiningError("");
              try {
                const response = await fetch(apiBaseUrl + "/api/v1/request-center", {
                  method: "POST",
                  headers: {"Content-Type":"application/json", Authorization:"Bearer "+accessToken},
                  body: JSON.stringify({
                    kind: "other",
                    title: "BALMZ Token Mining early access",
                    details: "I would like to register interest in official BALMZ mining programme updates, verified campaign rules, eligibility requirements, supported networks and any future reward-claim instructions. I understand that no mining round or token reward is currently active or guaranteed."
                  })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.detail || "Your mining interest could not be registered.");
                setMiningInterest(data.request || {kind:"other",title:"BALMZ Token Mining early access",status:"open"});
                setMiningMessage("Your interest was saved successfully.");
              } catch(error) {
                setMiningError(error.message || "Your mining interest could not be registered.");
              } finally {
                setMiningBusy(false);
              }
            }}>{miningBusy ? "Registering…" : "Register my interest →"}</button>
          </>
        )}
        <p className="security-note">No deposit, wallet signature, token approval or private key is required to register. Never share your recovery phrase. Registration is not a promise of token allocation or investment return.</p>
      </article>

      <div className="feature-grid mining-steps-grid">
        <article className="panel action-panel"><span className="mining-step-number">01</span><h3>Official rules first</h3><p>Networks, eligibility, campaign dates and reward limits will be published before any campaign opens.</p></article>
        <article className="panel action-panel"><span className="mining-step-number">02</span><h3>Wallet-specific eligibility</h3><p>Any future activity must be tied to a clearly identified wallet and verified participation criteria.</p></article>
        <article className="panel action-panel"><span className="mining-step-number">03</span><h3>Verifiable reward claims</h3><p>Claims will be shown only after a real reward contract, allocation and on-chain claim process are verified.</p></article>
      </div>
      <div className="security-note">Important: this page is currently an early-access registration hub, not a CPU/GPU miner or a live yield product. No background mining runs on your phone or computer.</div>
    </section>;
  }

  if (active === "Staking") {
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">ON-CHAIN POSITIONS</p><h1>Staking</h1><p className="muted">Read-only staking status for supported protocols.</p></div><button className="secondary" onClick={()=>setActive("Support Center")}>Request an integration →</button></div>
      <article className="panel action-panel"><h2>No verified staking provider is connected</h2><p>A wallet address alone cannot enumerate or value staking positions across arbitrary protocols. This workspace will show positions only after a verified protocol indexer and contract registry are configured.</p><div className="security-note">No sample positions, token balances, rewards, APRs or estimated returns are displayed. No staking approval or transaction signing is available here.</div><button className="primary" onClick={()=>{setSupportTitle("Staking integration request");setSupportDetails("Please enable read-only staking position discovery for supported networks and protocols.");setActive("Support Center");}}>Request staking support</button></article>
    </section>;
  }

  if (active === "Help & Docs") {
    const docs = [
      ["Getting started","Create a wallet profile or attach a public address from Wallets. A profile is not the same as a generated on-chain wallet.","Wallets"],
      ["Balances and prices","Balances require a verified source. Market quotes can be stale while the price provider is rate-limiting requests.","Portfolio"],
      ["Receive and deposit","Verify the destination address and network before sending. A displayed address is not proof that funds arrived.","Receive"],
      ["Transactions","Use the transaction hash and matching blockchain explorer to verify on-chain activity.","Transactions"],
      ["Security","Never share a seed phrase, private key, password, one-time code, or API secret. Store API secrets in backend environment variables.","API Keys"]
    ];
    return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">WORLD WALLET AI / DOCUMENTATION</p><h1>Help &amp; Docs</h1><p className="muted">Guidance for using the wallet safely and checking live data.</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div><div className="feature-grid">{docs.map(([title,body,target],i)=><article className="panel action-panel" key={title}><p className="feature-kicker">GUIDE {String(i+1).padStart(2,"0")}</p><h2>{title}</h2><p>{body}</p><button className="secondary" onClick={()=>setActive(target)}>Open {target} →</button></article>)}</div></section>;
  }
  if (active === "Support Center") {
    return <section className="content feature-content">
      <div className="page-heading"><div><p className="eyebrow">WORLD WALLET AI / SUPPORT</p><h1>Support Center</h1><p className="muted">Create and track a support request for this wallet account.</p></div><button className="secondary" onClick={()=>setActive("Help & Docs")}>Help &amp; Docs →</button></div>
      <article className="panel action-panel">
        <h2>Contact support</h2>
        <label>Request subject<input value={supportTitle} maxLength={120} onChange={event=>setSupportTitle(event.target.value)} placeholder="Describe the issue in a few words"/></label>
        <label>Details<textarea value={supportDetails} maxLength={1000} rows={5} onChange={event=>setSupportDetails(event.target.value)} placeholder="Include the affected page, network and approximate time. Never include passwords, API secrets, private keys or recovery phrases."/></label>
        {supportSubmitMessage && <div className={/created|submitted/i.test(supportSubmitMessage)?"feature-success":"feature-error"} role="status">{supportSubmitMessage}</div>}
        <button className="primary feature-submit" disabled={supportSubmitBusy||supportTitle.trim().length<2} onClick={async()=>{
          setSupportSubmitBusy(true);setSupportSubmitMessage("");
          try {
            const response=await fetch(apiBaseUrl+"/api/v1/request-center",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+accessToken},body:JSON.stringify({kind:"support",title:supportTitle.trim(),details:supportDetails.trim()})});
            const data=await response.json();if(!response.ok)throw new Error(data.detail||"Support request could not be submitted.");
            setSupportItems(previous=>[data.request,...previous]);setSupportTitle("");setSupportDetails("");setSupportSubmitMessage("Support request submitted and saved to your Request Center.");
          } catch(error) { setSupportSubmitMessage(error.message||"Support request could not be submitted."); }
          finally { setSupportSubmitBusy(false); }
        }}>{supportSubmitBusy?"Submitting…":"Submit support request →"}</button>
        <div className="security-note">Requests are saved to your authenticated wallet account. Support never needs your password, seed phrase, private key or one-time code.</div>
      </article>
      <article className="panel action-panel">
        <div className="panel-head"><div><h2>Your support requests</h2><span>Support-type requests saved for the active wallet</span></div><button className="secondary" onClick={async()=>{setSupportLoadError("");try{const response=await fetch(apiBaseUrl+"/api/v1/request-center",{headers:{Authorization:"Bearer "+accessToken},cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.detail||"Could not refresh requests.");setSupportItems((data.requests||[]).filter(item=>item.kind==="support"));}catch(error){setSupportLoadError(error.message||"Could not refresh requests.");}}}>↻ Refresh</button></div>
        {supportLoadError&&<div className="feature-error" role="alert">{supportLoadError}</div>}
        {supportItems.length?<div className="tool-list">{supportItems.map(item=><div className="tool-row" key={item.id}><div><b>{item.title}</b><small>{item.created_at?new Date(item.created_at).toLocaleString():"Saved request"} · {item.status}</small><small>{item.details}</small></div><strong>{item.status}</strong></div>)}</div>:<div className="live-chart-empty">No support requests have been submitted for this wallet yet.</div>}
      </article>
    </section>;
  }
  const moduleGuidance = {
    "Admin Editor":"Editing tools are not connected to a verified backend workflow yet.",
    "User Management":"Account changes require administrator-authorized server endpoints.",
    "System Settings":"Owner-only backend configuration health and read-only provider checks are available here; secret values remain backend-only.",
    "Logs & Activity":"A verified administrative audit-log endpoint is not connected yet. User transaction history is under Transactions.",
    "Role Management":"Role changes require server-side authorization and audit logging.",
    "Staking":"Staking is not enabled until supported contracts and transaction verification are configured.",
    "NFTs":"NFTs are not loaded from a verified wallet indexer. No sample NFTs are displayed."
  };
  const guidance = moduleGuidance[active];
  return <section className="content feature-content"><div className="page-heading"><div><p className="eyebrow">WORLD WALLET AI</p><h1>{active}</h1><p className="muted">{guidance ? "Module readiness" : "Feature workspace"}</p></div><button className="secondary" onClick={()=>setActive("Dashboard")}>← Dashboard</button></div><article className="panel placeholder-panel"><div className="feature-icon">✦</div><h2>{active}</h2><p>{guidance || "This module does not yet have a dedicated verified workflow. Use the connected pages below rather than treating this page as an active service."}</p><div className="page-actions"><button className="secondary" onClick={()=>setActive("Wallets")}>Wallets</button><button className="secondary" onClick={()=>setActive("Transactions")}>Transactions</button><button className="secondary" onClick={()=>setActive("Help & Docs")}>Help &amp; Docs</button></div></article></section>;
}
