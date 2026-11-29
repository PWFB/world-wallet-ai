import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const appSource = readFileSync(new URL("./App.jsx", import.meta.url), "utf8");
const appCssSource = readFileSync(new URL("./App.css", import.meta.url), "utf8");
const featureSource = readFileSync(new URL("./FeaturePage.jsx", import.meta.url), "utf8");
const receiptCenterSource = readFileSync(new URL("./ReceiptCenter.jsx", import.meta.url), "utf8");
const activityTraceSource = readFileSync(new URL("./ActivityTrace.jsx", import.meta.url), "utf8");
const portfolioRefreshSource = readFileSync(new URL("./FeaturePage.jsx", import.meta.url), "utf8");
const dashboardWalletPanelSource = readFileSync(new URL("./DashboardWalletPanel.jsx", import.meta.url), "utf8");
const walletVaultSource = readFileSync(new URL("./WalletVault.jsx", import.meta.url), "utf8");
const walletAddressesSource = readFileSync(new URL("./wallet-addresses.js", import.meta.url), "utf8");
const walletAddressBalanceSource = readFileSync(new URL("./wallet-address-balance.js", import.meta.url), "utf8");
const walletAddressAttachSource = readFileSync(new URL("./wallet-address-attach-response.js", import.meta.url), "utf8");
const walletAddressTestsSource = readFileSync(new URL("./wallet-addresses.test.js", import.meta.url), "utf8");
const balmzAiSource = readFileSync(new URL("./BalmzAI.jsx", import.meta.url), "utf8");
const returnCenterSource = readFileSync(new URL("./MainnetReturnCenter.jsx", import.meta.url), "utf8");
const aptSource = readFileSync(new URL("../../../apps/android-aptido/app/src/main/java/com/balmz/aptido/MainActivity.kt", import.meta.url), "utf8");
import { NAVIGATION_ICONS, ROOT_SHORTCUTS, WALLET_NAVIGATION } from "./navigation.js";
import { validateWalletListResponse } from "./wallet-list-response.js";
import { readAccountWalletPage, resolveWalletPageFromHash, walletPageStorageKey } from "./wallet-page-navigation.js";

test("Wallets bounds wallet and saved-address list requests and exposes timeout failures", () => {
  assert.match(featureSource, /WALLET_LIST_REQUEST_TIMEOUT_MS = 20000/);
  assert.match(featureSource, /async function fetchWalletListWithTimeout\(/);
  const helperStart = featureSource.indexOf("async function fetchWalletListWithTimeout");
  const helperEnd = featureSource.indexOf("const WALLET_ADDRESS_BALANCE_TIMEOUT_MS", helperStart);
  const helper = featureSource.slice(helperStart, helperEnd);
  assert.match(helper, /controller\.abort\(\)/);
  assert.match(helper, /await response\.json\(\)/);
  assert.match(helper, /window\.clearTimeout\(timeoutId\)/);
  assert.match(helper, /timed out after 20 seconds/);
  const loadAddressesStart = featureSource.indexOf("const loadAddresses = async");
  const loadAddressesEnd = featureSource.indexOf("const loadWallets = async", loadAddressesStart);
  const addressLoader = featureSource.slice(loadAddressesStart, loadAddressesEnd);
  assert.match(addressLoader, /fetchWalletListWithTimeout/);
  assert.match(addressLoader, /Saved address list is unavailable/);
  const loadWalletsStart = featureSource.indexOf("const loadWallets = async");
  const loadWalletsEnd = featureSource.indexOf("useEffect(() => {\n    loadWallets();", loadWalletsStart);
  const walletLoader = featureSource.slice(loadWalletsStart, loadWalletsEnd);
  assert.match(walletLoader, /fetchWalletListWithTimeout/);
  assert.match(walletLoader, /setMessage\(error\.message/);
});

test("manual public-address attachment bounds both the save and server-confirmation requests", () => {
  const start = featureSource.indexOf("const addAddress = async () =>");
  const end = featureSource.indexOf("const verifyAddressOwnership = async", start);
  const flow = featureSource.slice(start, end);
  assert.equal((flow.match(/fetchWalletListWithTimeout\(/g) || []).length, 2,
    "address save and persistence confirmation must both use the bounded request helper");
  assert.match(flow, /Wallet address attachment request/);
  assert.match(flow, /Saved address confirmation request/);
  assert.match(flow, /Address saved but not ownership-verified/);
  assert.match(flow, /No transaction was sent/);
});

test("wallet switching validates the server-confirmed active wallet before refreshing balances", () => {
  assert.match(featureSource, /validateWalletActivationResponse\(data, id\)/);
  const start = featureSource.indexOf("const switchWallet = async id =>");
  const end = featureSource.indexOf("const addAddress = async", start);
  const flow = featureSource.slice(start, end);
  assert.ok(flow.indexOf("validateWalletActivationResponse(data, id)") < flow.indexOf("/api/v1/wallet/refresh"));
  assert.match(flow, /const reloadResult = await loadWallets\(\)/);
});

test("imported wallet attachment validates each saved public address against the server response", () => {
  const start = walletVaultSource.indexOf("async function attachSelectedWalletToAccount()");
  const end = walletVaultSource.indexOf("async function verifySelectedWalletAddresses()", start);
  const attachFlow = walletVaultSource.slice(start, end);
  assert.match(attachFlow, /validateWalletAddressAttachResponse\(addressData, serverWalletId, addressNetwork, addressValue\)/);
  assert.match(walletAddressAttachSource, /data\.wallet_id/);
  assert.match(walletAddressAttachSource, /data\.address\.network/);
  assert.match(walletAddressAttachSource, /data\.address\.address/);
});

test("external wallet address attachment validates the exact wallet, network, and address response", () => {
  const start = featureSource.indexOf("// Attach every saved external EVM address");
  const end = featureSource.indexOf("const refreshActiveWallet = async", start);
  const flow = featureSource.slice(start, end);
  assert.match(flow, /validateWalletAddressAttachResponse\(data, walletId, externalNetwork, connection\.address\)/);
  assert.match(flow, /if \(!response\.ok\) throw new Error/);
  assert.ok(flow.indexOf("validateWalletAddressAttachResponse") < flow.indexOf("await loadAddresses(walletId)"));
});

test("transaction explorer links normalize whitespace and hyphenated network names correctly", () => {
  assert.ok(featureSource.includes('replace(/[\\s-]+/g, "_")'),
    "transaction explorer network normalization must use a whitespace character class");
  assert.ok(!featureSource.includes('replace(/[\\\\s-]+/g, "_")'),
    "transaction explorer must not match the literal letter s instead of whitespace");
  const start = featureSource.indexOf("function transactionExplorerUrl");
  const end = featureSource.indexOf("function tokenExplorerUrl", start);
  const explorer = featureSource.slice(start, end);
  for (const network of ["ethereum", "bnb", "sepolia", "polygon", "solana_mainnet", "solana_devnet"]) {
    assert.ok(explorer.includes('network === "' + network + '"'), "missing explorer network: " + network);
  }
});

test("sidebar navigation starts with the wallet dashboard", () => {
  const groups = Object.entries(WALLET_NAVIGATION);
  assert.equal(groups[0][0], "MY WALLET");
  assert.equal(groups[0][1][0], "Dashboard");
});

test("the main wallet actions are reachable from the sidebar", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  for (const page of ["Wallets", "Portfolio", "Send", "Receive", "Deposit", "Withdraw", "Swap", "Transactions"]) {
    assert.ok(pages.includes(page), page + " must be reachable");
  }
});

test("every sidebar destination has an explicit screen handler from first to last", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  const applicationSource = appSource + "\n" + featureSource;
  const missing = pages.filter(page => {
    const markers = [
      'active === "' + page + '"',
      'active==="' + page + '"',
      "active === '" + page + "'",
      "active==='" + page + "'",
    ];
    return !markers.some(marker => applicationSource.includes(marker));
  });
  assert.deepEqual(missing, [], "Sidebar pages without a direct render route");
  assert.equal(pages.at(-1), "Help & Docs", "The audit must include the final sidebar destination");
});


test("the sidebar ends its support group with Help and Docs", () => {
  const groups = Object.keys(WALLET_NAVIGATION);
  assert.equal(groups.at(-1), "HELP & DOCS");
  assert.deepEqual(WALLET_NAVIGATION["HELP & DOCS"], ["Support Center", "Request Center", "Help & Docs"]);
});

test("every sidebar page has a meaningful icon and appears only once", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  assert.equal(new Set(pages).size, pages.length, "navigation labels must be unique");
  for (const page of pages) {
    assert.ok(typeof NAVIGATION_ICONS[page] === "string" && NAVIGATION_ICONS[page].length > 0, "missing icon for " + page);
  }
});

test("Root hub shortcuts resolve to real sidebar pages", () => {
  const pages = new Set(Object.values(WALLET_NAVIGATION).flat());
  assert.equal(ROOT_SHORTCUTS.length, 7, "Root hub should remain compact while highlighting mining");
  for (const page of ROOT_SHORTCUTS) assert.ok(pages.has(page), "Root shortcut must resolve: " + page);
});


test("dashboard More opens the Root shortcut hub instead of duplicating the sidebar catalogue", () => {
  assert.doesNotMatch(appSource, /dashboard-more-grid|dashboard-more-sheet/);
  assert.match(appSource, /aria-label="Open all wallet pages and tools"/);
  assert.match(appSource, /setRootSearch\(""\);\s*setMobileMenuOpen\(true\)/);
  assert.match(appSource, /mobile-root-menu/);
});

test("Staking and NFTs stay explicitly unavailable until their providers are verified", () => {
  const start = featureSource.indexOf('if (active === "Staking" || active === "NFTs")');
  const end = featureSource.indexOf('if (active === "Verify Contract")', start);
  const section = featureSource.slice(start, end);
  assert.match(section, /This feature is not enabled for this wallet yet/);
  assert.match(section, /No assets are staked and no rewards are being reported/);
  assert.match(section, /ordinary token balances as NFTs/);
  assert.doesNotMatch(section, /assets\.map\(/);
  assert.doesNotMatch(section, /className="primary[^"]*"[^>]*>\s*(?:Stake|Withdraw|Claim)\b/i);
});

test("the formerly incomplete profile, support, NFT, and staking destinations have dedicated screens", () => {
  for (const page of ["Profile", "Support Center", "NFTs", "Staking"]) {
    assert.ok(featureSource.includes('active === "' + page + '"'), "missing dedicated page: " + page);
  }
  assert.match(featureSource, /Submit support request/);
  assert.match(featureSource, /api\/v1\/wallet\/nfts/);
});

test("admin destinations use server-backed restricted endpoints", () => {
  for (const endpoint of [
    "/api/v1/admin/announcement",
    "/api/v1/admin/users",
    "/api/v1/admin/settings",
    "/api/v1/admin/activity",
    "/api/v1/admin/roles",
  ]) assert.ok(featureSource.includes(endpoint), "missing admin endpoint: " + endpoint);
});


test("Etherscan API Test is directly discoverable in Admin and uses the owner-only read-only backend probe", () => {
  assert.ok(WALLET_NAVIGATION.ADMIN.includes("Etherscan API Test"));
  assert.ok(NAVIGATION_ICONS["Etherscan API Test"]);
  assert.match(featureSource, /active === "Etherscan API Test"/);
  assert.match(featureSource, /Test Etherscan API/);
  assert.match(featureSource, /api\/v1\/admin\/etherscan-provider\/test/);
  assert.match(featureSource, /fixed public probe address/);
});


test("admin System Settings labels all four Etherscan V2 networks correctly", () => {
  assert.match(featureSource, /Read-only API key checks for Ethereum, BNB Chain, Sepolia, and Polygon PoS/);
  assert.ok(featureSource.includes('item.network==="ethereum"?"Ethereum Mainnet":item.network==="bnb"?"BNB Chain Mainnet":item.network==="sepolia"?"Ethereum Sepolia":item.network==="polygon"?"Polygon PoS Mainnet":"Unknown network"'));
});

test("admin System Settings exposes Alchemy runtime verification without client-side secrets", () => {
  assert.match(featureSource, /Alchemy NFT API connectivity/);
  assert.match(featureSource, /Test Alchemy API/);
  assert.match(featureSource, /api\/v1\/admin\/nft-provider\/test/);
  assert.match(featureSource, /secret values are never returned/);
});


test("dashboard omits duplicate environment and chain catalogue cards while keeping wallet balance", () => {
  assert.doesNotMatch(appSource, /ACTIVE ENVIRONMENT/);
  assert.doesNotMatch(appSource, /web3-wallet-context/);
  assert.doesNotMatch(appSource, /dashboard-chain-grid/);
  assert.match(appSource, /web3-balance-grid/);
});


test("Wallet balance requests are invalidated when the account changes or the Wallets screen unmounts", () => {
  assert.match(featureSource, /walletLoadContextRef\.current = context;\s*balanceRequestGeneration\.current \+= 1;/);
  assert.match(featureSource, /return \(\) => \{\s*walletLoadGeneration\.current \+= 1;\s*balanceRequestGeneration\.current \+= 1;/);
  assert.match(featureSource, /balanceRequestGeneration\.current/);
});

test("Wallet balance refresh controls do not show the ambiguous Checking label", () => {
  assert.match(featureSource, /balance\?\.loading \? "Refreshing…" : "Refresh balance"/);
  assert.doesNotMatch(featureSource, /balance\?\.loading \? "Checking…"/);
});

test("WalletVault remounts when the authenticated account changes", () => {
  assert.match(featureSource, /<WalletVault key=\{accountUserId \|\| "anonymous"\}/);
});

test("Wallets ignores stale list and address responses after an account switch", () => {
  assert.match(featureSource, /const walletLoadGeneration = useRef\(0\)/);
  assert.match(featureSource, /const generation = \+\+walletLoadGeneration\.current/);
  assert.match(featureSource, /generation !== walletLoadGeneration\.current/);
  assert.match(featureSource, /walletLoadContextRef\.current !== context/);
  assert.match(featureSource, /setWalletAddresses\(\[\]\)/);
  assert.match(featureSource, /\[accessToken, accountUserId\]/);
  assert.match(featureSource, /return \(\) => \{\s*walletLoadGeneration\.current \+= 1;\s*balanceRequestGeneration\.current \+= 1;/);
});

test("cached portfolio snapshots are isolated by authenticated account", () => {
  assert.match(appSource, /world_wallet_portfolio_cache_v2:/);
  assert.match(appSource, /cached\?\.user_id === accountUserId/);
  assert.match(appSource, /if \(!accountUserId\) \{/);
  assert.doesNotMatch(appSource, /localStorage\.getItem\("world_wallet_last_confirmed_portfolio_v1"\)/);
});

test("BALMZ presale offers wallet-linked early-access registration without enabling payments", () => {
  assert.match(featureSource, /BALMZ Presale early access/);
  assert.match(featureSource, /Register for presale updates/);
  assert.match(featureSource, /payment acceptance remains disabled/i);
  assert.match(featureSource, /Presale not open/);
});

test("WizzU Helper is discoverable and opens the guided wallet verification workflow", () => {
  assert.ok(WALLET_NAVIGATION.EXPLORE.includes("WizzU Helper"));
  assert.ok(NAVIGATION_ICONS["WizzU Helper"]);
  assert.match(featureSource, /active === "WizzU Helper"/);
  assert.match(featureSource, /WalletWizard/);
  assert.match(balmzAiSource, /WizzU Helper/);
});

test("BALMZ Token Mining is discoverable and has a genuine early-access registration workflow", () => {
  assert.ok(WALLET_NAVIGATION.EXPLORE.includes("Token Mining"));
  assert.ok(ROOT_SHORTCUTS.includes("Token Mining"));
  assert.ok(NAVIGATION_ICONS["Token Mining"]);
  assert.match(featureSource, /BALMZ Token Mining/);
  assert.match(featureSource, /Register my interest/);
  assert.match(featureSource, /BALMZ Token Mining early access/);
  assert.match(featureSource, /No background mining runs on your phone or computer/);
  assert.match(featureSource, /No claimable BALMZ rewards are being represented/);
});

test("Wallets page exposes a provider-specific OKX EVM connection flow", () => {
  assert.match(featureSource, /Connect OKX Wallet/);
  assert.match(featureSource, /window\.okxwallet/);
  assert.match(featureSource, /eth_requestAccounts/);
  assert.match(featureSource, /world_wallet_external_connections_v2/);
  assert.match(featureSource, /ownership is not yet verified/i);
  assert.match(featureSource, /Verify ownership/);
  assert.match(featureSource, /No transaction was sent/);
});

test("WalletConnect ownership proof requires only the target EVM chain and personal_sign", () => {
  assert.match(featureSource, /chains: \[1, 56, 137, 11155111\]/,
    "the general WalletConnect connection can still request all supported EVM networks");
  const proofStart = featureSource.indexOf("const verifyAddressOwnership");
  const proofEnd = featureSource.indexOf("const checkAddressBalance", proofStart);
  const proofFlow = featureSource.slice(proofStart, proofEnd);
  assert.match(proofFlow, /chains: \[expectedChain\]/,
    "ownership verification must request only the chain for the selected address");
  assert.match(proofFlow, /expectedChainReference/);
  assert.match(proofFlow, /expectedChainApproved/);
  assert.doesNotMatch(proofFlow, /allSupportedChains/);
  assert.match(proofFlow, /personal_sign/);
});

test("OKX connection records remain separate from Binance records for the same chain and address", () => {
  const start = featureSource.indexOf("const connectOkxWallet");
  const end = featureSource.indexOf("const connectBinanceWallet", start);
  const okxFlow = featureSource.slice(start, end);
  assert.match(okxFlow, /providerId \|\| item\.provider[\s\S]*?=== "okx"/);
  assert.match(okxFlow, /provider: "okx"/);
  assert.match(okxFlow, /window\.okxwallet/);
});

test("WalletConnect QR connection is available from the Wallets page without a duplicate sidebar page", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  assert.ok(!pages.includes("Wallet Connect"));
  assert.match(featureSource, /Connect WalletConnect \(QR\)/);
  assert.match(featureSource, /EthereumProvider\.init/);
  assert.match(featureSource, /VITE_WALLETCONNECT_PROJECT_ID/);
  assert.match(featureSource, /collectWalletConnectAccounts/);
  assert.match(featureSource, /mergeWalletConnectConnections/);
  assert.match(featureSource, /world_wallet_external_connections_v2/);
  assert.match(featureSource, /ownership remains unverified/i);
  assert.match(featureSource, /No transaction was sent/);
  assert.doesNotMatch(appSource, /WalletConnect|walletconnect/i);
  assert.doesNotMatch(returnCenterSource, /WalletConnect|walletconnect|onConnectWalletConnect/i);
});
test("private Bank & Crypto services are tucked behind a collapsed APT section", () => {
  assert.ok(!Object.values(WALLET_NAVIGATION).flat().includes("US Bank Transfers"));
  assert.match(aptSource, /listOf\("Home", "Wallets", "More", "AI Chat"/);
  assert.match(aptSource, /var showPrivateServices by remember/);
  assert.match(aptSource, /Open private services/);
  assert.match(aptSource, /onRefreshPrivateServicesStatus/);
  assert.match(aptSource, /onBuyCrypto/);
  assert.match(aptSource, /usBankTransferStatus/);
  assert.doesNotMatch(aptSource, /Plaid|PlaidLink|OpenPlaidLink/);
});

test("crypto purchases require Coinbase readiness and ownership-verified mainnet destinations", () => {
  assert.match(aptSource, /enabled = !busy && coinbaseOnrampEnabled/);
  assert.match(aptSource, /ownershipVerified && address.network in setOf\("bitcoin", "ethereum", "solana_mainnet"\)/);
  assert.match(aptSource, /\/api\/v1\/bankconnect\/crypto\/buy-session/);
  assert.match(aptSource, /\/api\/v1\/bankconnect\/crypto\/status/);
});

test("web and APT dashboard cards have working navigation or action handlers", () => {
  assert.match(appSource, /function dashboardCardAction\(onActivate\)/);
  assert.ok((appSource.match(/dashboard-action-card/g) || []).length >= 10);
  assert.match(appSource, /setSelectedCoin\(symbol\)/);
  assert.match(appSource, /setFocusedTransaction\(a\)/);
  assert.match(appSource, /setActive\("Proof of Reserves"\)/);
  assert.match(aptSource, /onNavigate = \{ destination -> tab = destination \}/);
  assert.match(aptSource, /Modifier\.clickable\(onClick = onClick\)/);
});

test("Bitcoin external wallet connection is removed without removing built-in Bitcoin wallet support", () => {
  assert.doesNotMatch(returnCenterSource, /connectBitcoin|normalizeOkxBitcoinAccount/);
  assert.doesNotMatch(returnCenterSource, /key: "bitcoin"/);
  assert.match(aptSource, /"Bitcoin Mainnet" to "bitcoin"/);
});


test("Binance Web3 Wallet can be selected as a mainnet deposit recipient", () => {
  assert.match(featureSource, /Deposit to your Binance Web3 Wallet/);
  assert.match(featureSource, /Binance Web3 Wallet destination filled/);
  assert.match(featureSource, /Use Binance Wallet/);
  assert.match(featureSource, /\["ethereum", "bnb"\]/);
  assert.match(featureSource, /window\.binancew3w\?\.ethereum/);
  assert.match(featureSource, /does not initiate a transfer/);
  assert.match(featureSource, /eth_sendTransaction/);
  assert.match(featureSource, /ownership_verified === true/);
});


test("normal Connect Wallet remains a separate injected-provider discovery flow", () => {
  assert.match(featureSource, /Connect Wallet/);
  assert.match(featureSource, /discoverEip6963Providers/);
  assert.match(featureSource, /eip6963-wallets/);
  assert.match(featureSource, /connectDiscoveredWallet/);
  assert.match(featureSource, /withProviderTimeout/);
  assert.match(featureSource, /Connect Wallet/);
  assert.match(featureSource, /discoverEip6963Providers/);
  assert.match(featureSource, /world_wallet_external_connections_v2/);
});

test("Phantom connects and attaches its Solana Mainnet address without claiming ownership verification", () => {
  assert.match(featureSource, /connectPhantomWallet/);
  assert.match(featureSource, /provider\.connect\(\)/);
  assert.match(featureSource, /namespace: "solana"/);
  assert.match(featureSource, /network: "solana_mainnet"/);
  assert.match(featureSource, /world_wallet_external_connections_v2/);
  assert.match(featureSource, /connection\.namespace === "solana" && connection\.network === "solana_mainnet"/);
  assert.match(featureSource, /ownership is not verified|not verified/i);
  assert.match(featureSource, /Verify Solana Mainnet with Phantom/);
});

test("injected wallet discovery utilities map supported chains and impose request timeouts", () => {
  const source = readFileSync(new URL("./eip6963-wallets.js", import.meta.url), "utf8");
  assert.match(source, /eip6963:announceProvider/);
  assert.match(source, /eip6963:requestProvider/);
  assert.match(source, /windowRef\.ethereum/);
  assert.match(source, /windowRef\.binancew3w/);
  assert.match(source, /windowRef\.okxwallet/);
  assert.match(source, /60000/); // connection handler's account-request timeout
});

test("wallet balance UI never converts missing provider data into a zero balance", () => {
  assert.match(walletAddressBalanceSource, /Number\(data\.balance\)/);
  assert.match(walletAddressBalanceSource, /Number\.isFinite\(balance\)/);
  assert.match(walletAddressBalanceSource, /no zero balance was assumed/);
  assert.match(featureSource, /validateWalletAddressBalanceResponse\(data/);
});


test("transaction explorer links require a hash valid for the recorded network", () => {
  const source = readFileSync(new URL("./ActivityTrace.jsx", import.meta.url), "utf8");
  assert.match(source, /const evmHash = \/\^0x\[a-f0-9\]\{64\}\$\/i/);
  assert.match(source, /const bitcoinHash = \/\^\[a-f0-9\]\{64\}\$\/i/);
  assert.match(source, /const solanaSignature = \/\^\[1-9A-HJ-NP-Za-km-z\]\{64,88\}\$\//);
  assert.match(source, /return evmHash \? "https:\/\/etherscan\.io\/tx\//);
  assert.match(source, /return solanaSignature \? "https:\/\/solscan\.io\/tx\//);
});


test("portfolio balances are scoped to a network and never coerce missing values to zero", () => {
  assert.match(featureSource, /syncedBalanceNetworks = \[\]/);
  assert.match(featureSource, /portfolioNetworkKey = item =>/);
  assert.match(featureSource, /hasNumericBalance = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== ""/);
  assert.match(featureSource, /USD value unavailable/);
  assert.match(appSource, /setSyncedBalanceNetworks/);
  assert.match(appSource, /network \+ ":" \+ symbol/);
  assert.match(appSource, /balanceSyncContextRef\.current !== nextContext/);
  assert.match(appSource, /setHasVerifiedMainnetBalance\(false\)/);
});


test("transaction detail explorer links require a network-specific valid transaction hash", () => {
  assert.match(featureSource, /const evmHash = \/\^0x\[a-f0-9\]\{64\}\$\/i/);
  assert.match(featureSource, /const hexHash = \/\^\[a-f0-9\]\{64\}\$\/i/);
  assert.match(featureSource, /const solanaSignature = \/\^\[1-9A-HJ-NP-Za-km-z\]\{64,88\}\$\//);
  assert.match(featureSource, /if \(network === "ethereum" \|\| network === "bnb" \|\| network === "sepolia" \|\| network === "polygon"\)/);
  assert.match(featureSource, /if \(network === "solana_mainnet" \|\| network === "solana_devnet"\)/);
  assert.match(featureSource, /if \(network === "bitcoin" \|\| network === "litecoin" \|\| network === "dogecoin"\)/);
  assert.match(featureSource, /return "";/);
});


test("Binance-linked ownership stays Binance-only while OKX accepts matching WalletConnect proof", () => {
  const start = featureSource.indexOf("const verifyAddressOwnership = async item =>");
  const end = featureSource.indexOf("const checkAddressBalance", start);
  const verifyFlow = featureSource.slice(start, end);
  assert.ok(verifyFlow.includes('expectedProviderId === "binance"'));
  assert.ok(verifyFlow.includes('const useWalletConnect = expectedProviderId !== "binance";'));
  assert.ok(verifyFlow.includes('expectedProviderId === "okx"'));
  assert.ok(verifyFlow.includes('walletConnectProviderRef.current'));
  assert.ok(verifyFlow.includes('[window.binancew3w?.ethereum]'));
  assert.match(verifyFlow, /if \(useWalletConnect && !walletConnectProviderRef\.current && walletConnectProjectId\)/);
  assert.match(verifyFlow, /if \(useWalletConnect && walletConnectProvider && !walletConnectProvider\.session\)/);
  assert.match(verifyFlow, /Open World Wallet AI inside Binance Wallet's DApp browser/);
  assert.match(verifyFlow, /WalletConnect QR or OKX Wallet's DApp browser/);
  assert.match(verifyFlow, /verified\.ownership_verified !== true/);
});


test("Transactions reloads and clears prior-wallet rows when the active wallet changes", () => {
  const start = featureSource.indexOf("async function loadTransactionHistory");
  const end = featureSource.indexOf("async function verifyDevnetDeposit", start);
  const historyLoader = featureSource.slice(start, end);
  assert.match(historyLoader, /const requestedWalletId = activeWalletContextRef\.current/);
  assert.match(historyLoader, /historyRequestGenerationRef\.current/);
  assert.match(historyLoader, /requestedWalletId !== activeWalletContextRef\.current/);
  assert.match(featureSource, /const activeWalletContextRef = useRef\(activeWalletId\)/);
  assert.match(featureSource, /\[active, accessToken, apiBaseUrl, activeWalletId\]/);
  assert.match(featureSource, /setHistoryTransactions\(\[\]\)/);
  assert.match(featureSource, /transaction history.*active wallet/i);
});

test("Receipts & Issues clears previous-wallet data and ignores stale receipt and transaction responses", () => {
  assert.match(receiptCenterSource, /const walletId = String\(wallet\?\.wallet_id \|\| wallet\?\.id \|\| wallet\?\.walletId \|\| ""\)/);
  assert.match(receiptCenterSource, /requestedWalletId !== walletIdRef\.current/);
  assert.match(receiptCenterSource, /requestId !== receiptRequestRef\.current/);
  assert.match(receiptCenterSource, /requestId !== transactionRequestRef\.current/);
  assert.match(receiptCenterSource, /setReceipts\(\[\]\);\s*setTransactions\(\[\]\);/);
  assert.match(receiptCenterSource, /invalid record list or pagination metadata/);
});

test("Activity Trace is bound to the active wallet and discards stale or malformed pages", () => {
  assert.match(featureSource, /<ActivityTrace accessToken=\{accessToken\} apiBaseUrl=\{apiBaseUrl\} activeWalletId=\{activeWalletId\}/);
  assert.match(activityTraceSource, /activeWalletIdRef\.current = String\(activeWalletId \|\| ""\)/);
  assert.match(activityTraceSource, /requestedWalletId !== activeWalletIdRef\.current/);
  assert.match(activityTraceSource, /requestGeneration !== requestGenerationRef\.current/);
  assert.match(activityTraceSource, /invalid record list/);
  assert.match(activityTraceSource, /inconsistent pagination metadata/);
});

test("Transactions rejects incomplete transaction arrays and inconsistent paging metadata", () => {
  const start = featureSource.indexOf("async function loadTransactionHistory");
  const end = featureSource.indexOf("async function verifyDevnetDeposit", start);
  const historyLoader = featureSource.slice(start, end);
  assert.match(historyLoader, /Array\.isArray\(data\.transactions\)/);
  assert.match(historyLoader, /Number\.isSafeInteger\(rawPagination\.offset\)/);
  assert.match(historyLoader, /rawPagination\.has_more === \(offset \+ data\.transactions\.length < rawPagination\.total\)/);
  assert.match(historyLoader, /malformed record/);
});


test("mobile network selectors use aligned label-and-select columns", () => {
  assert.ok(appCssSource.includes('grid-template-areas:'));
  assert.ok(appCssSource.includes('"environment-label network-label ."'));
  assert.ok(appCssSource.includes('"environment-select network-select refresh"'));
  assert.match(appSource, /id="mobile-environment-select"/);
  assert.match(appSource, /id="mobile-network-select"/);
});

test("verified portfolio balance loading is bounded, validated, and reports unavailable data", () => {
  assert.ok(appSource.includes("BALANCE_VERIFICATION_TIMEOUT_MS = 20000"));
  assert.match(appSource, /async function fetchWithTimeout[\s\S]*?controller\.abort\(\)/);
  assert.ok(appSource.includes("Verified Mainnet balance verification timed out after 20 seconds"));
  assert.match(appSource, /function validateBalanceVerificationReport/);
  assert.match(appSource, /Array\.isArray\(data\.assets\)/);
  assert.ok(appSource.includes('fetchWithTimeout(url, {'));
  assert.ok(appSource.includes('authorizedFetch(API_BASE_URL + "/api/v1/wallet/balance-verification")'));
  const manualRefreshStart = appSource.lastIndexOf('setBalanceVerificationBusy(true);', appSource.indexOf("↻ Refresh verified balances"));
  const manualRefresh = appSource.slice(manualRefreshStart, appSource.indexOf("↻ Refresh verified balances"));
  assert.match(manualRefresh, /fetchWithTimeout/);
  assert.match(manualRefresh, /validateBalanceVerificationReport/);
  assert.match(appSource, /\.catch\(error => \{ setBalanceVerificationReport\(null\); setBalanceVerificationError\(error\.message/);
  assert.ok(appSource.includes("Balance is unavailable; retry"));
});

test("missing wallet balances stay unavailable and cannot be treated as zero", () => {
  assert.match(featureSource, /rawSelectedAssetAvailable === null \|\| rawSelectedAssetAvailable === undefined \|\| rawSelectedAssetAvailable === ""/);
  assert.match(featureSource, /selectedAssetAvailable = Number\.isFinite\(parsedSelectedAssetAvailable\).*?\? parsedSelectedAssetAvailable\s*: null/s);
  assert.match(featureSource, /availableForAsset === null \|\| availableForAsset <= 0/);
  assert.match(featureSource, /balance is unavailable\. Refresh wallet data before submitting; no zero balance was assumed/);
  assert.doesNotMatch(featureSource, /Math\.max\(0, Number\(selectedAsset\.available_balance/);
});

test("known zero wallet balances remain distinct from unavailable balances", () => {
  assert.match(featureSource, /parsedSelectedAssetAvailable >= 0\s*\? parsedSelectedAssetAvailable\s*: null/);
  assert.match(featureSource, /selectedAssetAvailable === null \? "Unavailable" : number\(selectedAssetAvailable\)/);
});

test("WalletVault follows the active server wallet instead of retaining a local-only selection", () => {
  assert.match(walletVaultSource, /setSelectedId\(activeEntry\?\.walletId \|\| \(!activeWalletId \? localSelection\?\.walletId : ""\) \|\| ""\)/);
  assert.match(walletVaultSource, /This imported wallet is local-only until attached/);
});

test("Send rejects assets and networks without a live signer path before creating a transfer request", () => {
  const submitStart = featureSource.indexOf("async function submit(endpoint)");
  const submitEnd = featureSource.indexOf('if (active === "Return to OKX")', submitStart);
  const submitSource = featureSource.slice(submitStart, submitEnd);
  assert.match(submitSource, /endpoint\.includes\("\/transfers"\) && !isLiveEvm && !isLiveBitcoin/);
  assert.match(submitSource, /No transfer request was created and no funds were moved/);
  assert.ok(submitSource.indexOf("!isLiveEvm && !isLiveBitcoin") < submitSource.indexOf('fetch(apiBaseUrl + endpoint'));
});

test("Wallets address balance refresh is bounded and leaves timed-out data unavailable", () => {
  assert.ok(featureSource.includes("WALLET_ADDRESS_BALANCE_TIMEOUT_MS = 20000"));
  assert.ok(featureSource.includes("async function fetchWalletAddressBalanceWithTimeout"));
  assert.ok(featureSource.includes("controller.abort()"));
  const timeoutHelperStart = featureSource.indexOf("async function fetchWalletAddressBalanceWithTimeout");
  const timeoutHelperEnd = featureSource.indexOf("async function walletAuthHeaders", timeoutHelperStart);
  const timeoutHelper = featureSource.slice(timeoutHelperStart, timeoutHelperEnd);
  const fetchPosition = timeoutHelper.indexOf("await fetch(url");
  const parsePosition = timeoutHelper.indexOf("await response.json()");
  assert.ok(fetchPosition >= 0 && parsePosition > fetchPosition,
    "the 20-second timeout must remain active through response-body parsing");
  assert.match(timeoutHelper, /return \{ response, data \}/);
  assert.match(featureSource, /Wallet address balance request timed out after 20 seconds/);
  const start = featureSource.indexOf("const checkAddressBalance = async item =>");
  const end = featureSource.indexOf("const discoverWallets = async", start);
  const refresh = featureSource.slice(start, end);
  assert.match(refresh, /fetchWalletAddressBalanceWithTimeout/);
  assert.match(refresh, /validateWalletAddressBalanceResponse/);
  assert.match(walletAddressBalanceSource, /Number\.isFinite\(balance\)/);
  assert.match(walletAddressBalanceSource, /Balance remains unavailable; no zero balance was assumed/);
  assert.match(walletAddressBalanceSource, /data\.wallet_id !== walletId/);
  assert.match(walletAddressBalanceSource, /data\.network !== network/);
  assert.match(walletAddressBalanceSource, /data\.ownership_verified !== expectedVerified/);
  assert.ok(refresh.includes("loading: false, error: error.message"));
});

test("Send and Withdraw asset choices distinguish unavailable balances from verified zero", () => {
  assert.match(featureSource, /const rawAvailable = a\.available_balance \?\? a\.available \?\? a\.balance/);
  assert.match(featureSource, /typeof rawAvailable === "boolean" \? NaN : Number\(rawAvailable\)/);
  assert.match(featureSource, /Number\.isFinite\(parsedAvailable\) && parsedAvailable >= 0 \? number\(parsedAvailable\) : "Unavailable"/);
  assert.doesNotMatch(featureSource, /Math\.max\(0, Number\(a\.available_balance \?\? a\.available \?\? a\.balance \?\? 0\)\)/);
});

test("Polygon external wallet ownership verification uses chain ID 137 and Polygon PoS", () => {
  const start = featureSource.indexOf("const verifyAddressOwnership = async item =>");
  const end = featureSource.indexOf("const checkAddressBalance", start);
  const proofFlow = featureSource.slice(start, end);
  assert.match(proofFlow, /\["ethereum", "bnb", "polygon", "sepolia"\]\.includes\(item\.network\)/);
  assert.match(proofFlow, /polygon: 137/);
  assert.match(proofFlow, /polygon: "0x89"/);
  assert.match(proofFlow, /Polygon PoS Mainnet/);
  assert.match(proofFlow, /network: item\.network, address: item\.address/);
  assert.match(proofFlow, /personal_sign/);
});

test("switching Wallets invalidates prior balance data and reloads the server-selected wallet", () => {
  const start = featureSource.indexOf("const switchWallet = async id =>");
  const end = featureSource.indexOf("const addAddress = async", start);
  const switchSource = featureSource.slice(start, end);
  assert.ok(start >= 0 && end > start, "wallet switch handler must remain present");
  assert.match(switchSource, /balanceRequestGeneration\.current\s*\+=\s*1/);
  assert.match(switchSource, /setAddressBalances\(\{\}\)/);
  assert.match(switchSource, /POST/);
  assert.match(switchSource, /\/api\/v1\/wallets\/active/);
  assert.match(switchSource, /JSON\.stringify\(\{ wallet_id: id \}\)/);
  assert.ok(switchSource.indexOf("const refreshResponse = await fetch") < switchSource.indexOf("await loadWallets()"),
    "switch must attempt live refresh before reloading the canonical wallet list");
  assert.match(switchSource, /if \(!refreshResponse\.ok\) \{[\s\S]*?refreshWarning =/);
  assert.match(switchSource, /Live balance refresh failed/);
  assert.match(switchSource, /Always read the server's canonical active_wallet_id/);
  assert.match(switchSource, /await loadWallets\(\)/);
  assert.match(switchSource, /Wallet switched\. The selected wallet is active\./);
  assert.match(switchSource, /const recoveryResult = await loadWallets\(\)/);
  assert.match(switchSource, /recoveryResult\.activeWalletId/);
  assert.match(switchSource, /The requested wallet is active on the server, although the switch response was interrupted/);
});


test("Wallets invalidates in-flight address actions when the active wallet changes", () => {
  const switchStart = featureSource.indexOf("const switchWallet = async id =>");
  const switchEnd = featureSource.indexOf("const addAddress = async () =>", switchStart);
  const switchFlow = featureSource.slice(switchStart, switchEnd);
  assert.match(switchFlow, /walletLoadGeneration\.current \+= 1/);
  assert.match(switchFlow, /balanceRequestGeneration\.current \+= 1/);
  assert.match(switchFlow, /setVerificationBusy\(""\)/);

  const addStart = featureSource.indexOf("const addAddress = async () =>");
  const verifyStart = featureSource.indexOf("const verifyAddressOwnership = async item =>", addStart);
  const addFlow = featureSource.slice(addStart, verifyStart);
  assert.match(addFlow, /const operationGeneration = walletLoadGeneration\.current/);
  assert.match(addFlow, /const isCurrentOperation = \(\) => operationGeneration === walletLoadGeneration\.current/);
  assert.match(addFlow, /if \(!isCurrentOperation\(\)\) return/);
  assert.match(addFlow, /if \(isCurrentOperation\(\)\) setBusy\(false\)/);
  assert.match(addFlow, /const addressStatusPrefix = ownershipVerified[\s\S]*Address saved; ownership remains unverified\./);
  assert.doesNotMatch(addFlow, /Address saved and verified\./);

  const balanceStart = featureSource.indexOf("const checkAddressBalance = async item =>", verifyStart);
  const verifyFlow = featureSource.slice(verifyStart, balanceStart);
  assert.match(verifyFlow, /const operationGeneration = walletLoadGeneration\.current/);
  assert.match(verifyFlow, /if \(!isCurrentOperation\(\)\) return/);
  assert.match(verifyFlow, /if \(isCurrentOperation\(\)\) setVerificationBusy\(""\)/);
  assert.match(verifyFlow, /if \(!isCurrentOperation\(\)\) return;\s*const verifyResponse = await fetch/);
  assert.match(verifyFlow, /if \(!isCurrentOperation\(\)\) return;[\s\S]*?setWalletAddresses\(refreshedAddresses\)/);
});


test("Wallet switch reloads the server-selected wallet even when live refresh fails", () => {
  const start = featureSource.indexOf("const switchWallet = async id =>");
  const end = featureSource.indexOf("const addAddress = async", start);
  const source = featureSource.slice(start, end);
  const refreshStart = source.indexOf("const { response: refreshResponse, data: refreshData } = await fetchWalletMutationWithTimeout");
  const refreshCatch = source.indexOf("} catch (error) {", refreshStart);
  const canonicalReload = source.indexOf("await loadWallets()", refreshCatch);
  assert.ok(refreshStart >= 0 && refreshCatch > refreshStart, "refresh must have an isolated failure handler");
  assert.ok(canonicalReload > refreshCatch, "canonical wallet reload must follow the refresh failure handler");
  assert.match(featureSource, /const walletSwitchGeneration = useRef\(0\)/);
  assert.match(source, /const switchGeneration = \+\+walletSwitchGeneration\.current/);
  assert.match(source, /if \(!isCurrentSwitch\(\)\) return/);
  assert.match(source, /if \(isCurrentSwitch\(\)\) setBusy\(false\)/);
});


test("WalletManager accepts address lists only for the requested wallet and a valid array", () => {
  const addressStart = featureSource.indexOf("const loadAddresses = async");
  const walletStart = featureSource.indexOf("const loadWallets = async", addressStart);
  const loader = featureSource.slice(addressStart, walletStart);
  assert.match(loader, /String\(data\.wallet_id \|\| ""\) === String\(id\)/);
  assert.match(loader, /Array\.isArray\(data\.addresses\)/);
  assert.match(loader, /item\.address\.trim\(\)/);
  assert.match(loader, /item\.network\.trim\(\)/);
  assert.match(loader, /setAddressesLoadedForWallet\(responseMatchesWallet \? id : ""\)/);
  assert.match(loader, /return responseMatchesWallet/);
});

test("Wallet reload exposes list and address-load outcomes without converting failures into success", () => {
  const addressStart = featureSource.indexOf("const loadAddresses = async");
  const walletStart = featureSource.indexOf("const loadWallets = async", addressStart);
  const effectStart = featureSource.indexOf("useEffect(() => {", walletStart);
  const addressLoader = featureSource.slice(addressStart, walletStart);
  const walletLoader = featureSource.slice(walletStart, effectStart);
  assert.match(addressLoader, /return responseMatchesWallet/);
  assert.match(addressLoader, /return false/);
  assert.ok(walletLoader.includes("return { loaded: true, stale: false, addressesLoaded, activeWalletId: activeId }"));
  assert.ok(walletLoader.includes("return { loaded: false, stale: false, addressesLoaded: false"));
  assert.match(walletLoader, /stale: true/);

  const switchStart = featureSource.indexOf("const switchWallet = async id =>");
  const switchEnd = featureSource.indexOf("const addAddress = async", switchStart);
  const switchFlow = featureSource.slice(switchStart, switchEnd);
  assert.match(switchFlow, /const reloadResult = await loadWallets\(\)/);
  assert.match(switchFlow, /if \(!reloadResult\?\.loaded\)/);
  assert.match(switchFlow, /if \(!reloadResult\.addressesLoaded\)/);
  assert.match(switchFlow, /The server accepted the wallet switch, but the active wallet list could not be reloaded/);
});


test("wallet refresh results are applied only while their owning wallet view is current", () => {
  const refreshStart = featureSource.indexOf("const refreshActiveWallet = async");
  const createStart = featureSource.indexOf("const createWallet = async", refreshStart);
  const refreshFlow = featureSource.slice(refreshStart, createStart);
  assert.match(refreshFlow, /if \(!shouldApply\(\)\) return false/);
  assert.ok(refreshFlow.indexOf("if (!shouldApply()) return false") < refreshFlow.indexOf("onWalletUpdated?."));
  assert.match(featureSource, /refreshActiveWallet\(\(\) => !cancelled\)/);

  const createEnd = featureSource.indexOf("const switchWallet = async id =>", createStart);
  const createFlow = featureSource.slice(createStart, createEnd);
  assert.match(createFlow, /const operationGeneration = \+\+walletSwitchGeneration\.current/);
  assert.match(createFlow, /const reloadResult = await loadWallets\(\)/);
  assert.match(createFlow, /if \(!reloadResult\?\.loaded\)/);
  assert.match(createFlow, /refreshActiveWallet\(isCurrentOperation\)/);
  assert.match(createFlow, /Wallet was created on the server, but the wallet list could not be reloaded/);
});

test("WalletVault import stays local until an explicit attach action sends only public addresses and signatures", () => {
  const importStart = walletVaultSource.indexOf("async function importWalletBackupContent");
  const importEnd = walletVaultSource.indexOf("async function handleLocalBackupFile", importStart);
  const importFlow = walletVaultSource.slice(importStart, importEnd);
  assert.ok(importStart >= 0 && importEnd > importStart);
  assert.match(importFlow, /persistVault\(\[\.\.\.importedEntries, \.\.\.entries\]\)/);
  assert.match(importFlow, /Nothing was sent to the World Wallet AI backend/);
  assert.doesNotMatch(importFlow, /fetch\(/);

  const attachStart = walletVaultSource.indexOf("async function attachSelectedWalletToAccount");
  const verifyStart = walletVaultSource.indexOf("async function verifySelectedWalletAddresses", attachStart);
  const attachFlow = walletVaultSource.slice(attachStart, verifyStart);
  assert.match(attachFlow, /Unlock this imported wallet with its vault password/);
  assert.match(attachFlow, /window\.confirm\(/);
  assert.match(attachFlow, /JSON\.stringify\(\{ network: addressNetwork, address: addressValue, label:/);
  assert.match(attachFlow, /JSON\.stringify\(\{ challenge_id: challenge\.challenge_id, signature:/);
  assert.doesNotMatch(attachFlow, /JSON\.stringify\(\{[^}]*mnemonic/);
  assert.doesNotMatch(attachFlow, /JSON\.stringify\(\{[^}]*privateKey/);
});


test("Wallets derives Polygon from the EVM key, attaches it, verifies ownership, and keeps transfers disabled", () => {
  assert.match(walletAddressesSource, /polygon:\s*ethereum/);
  assert.match(walletAddressTestsSource, /assert\.equal\(addresses\.polygon, addresses\.ethereum\)/);
  assert.match(featureSource, /"polygon", "bitcoin", "solana_mainnet"/);
  assert.ok(featureSource.includes('<option value="polygon">Polygon PoS Mainnet</option>'));
  assert.match(featureSource, /\["ethereum", "sepolia", "bnb", "polygon"\]\.includes\(a\.network\)/);
  assert.match(featureSource, /verified read-only balance; Polygon transfers disabled/);
  assert.match(walletVaultSource, /\["polygon", "evm", "m\/44'\/60'\/0'\/0\/0"\]/);
  assert.match(walletVaultSource, /\["polygon", addresses\.polygon, "evm", "m\/44'\/60'\/0'\/0\/0"\]/);
  assert.match(walletVaultSource, /!recoveryPhrase && !\["ethereum", "bnb", "polygon"\]\.includes\(proofNetwork\)/);
  assert.match(walletVaultSource, /!recoveryPhrase && !\["ethereum", "bnb", "polygon"\]\.includes\(networkName\)/);
});


test("verified Polygon POL balances appear in Portfolio Mainnet holdings and activity labels", () => {
  const portfolioStart = featureSource.indexOf('if (active === "Portfolio")');
  const portfolioEnd = featureSource.indexOf('if (active === "Markets")', portfolioStart);
  const portfolio = featureSource.slice(portfolioStart, portfolioEnd);
  assert.match(portfolio, /const mainnetNetworks = \["bitcoin", "ethereum", "bnb", "polygon", "solana_mainnet"\]/);
  assert.match(portfolio, /Polygon PoS/);
  assert.match(appSource, /polygon: "Polygon PoS Mainnet"/);
  assert.match(appSource, /setSyncedBalanceNetworks\(\[\.\.\.new Set\(live\.updates\.map/);
  assert.match(featureSource, /syncedBalanceNetworks\.includes\(portfolioNetworkKey\(item\)\)/);
});


test("POL is available for Receive and Deposit only while Polygon transfers stay disabled", () => {
  const optionsStart = featureSource.indexOf("const RECEIVE_ASSET_OPTIONS = [");
  const networksStart = featureSource.indexOf("const networksForAsset =", optionsStart);
  const receiveStart = featureSource.indexOf("const receiveNetworksForAsset =", networksStart);
  const savedStart = featureSource.indexOf("function getSavedExternalConnections", receiveStart);
  const receiveOptions = featureSource.slice(optionsStart, networksStart);
  const sendNetworkOptions = featureSource.slice(networksStart, receiveStart);
  const receiveMapping = featureSource.slice(receiveStart, savedStart);
  assert.match(receiveOptions, /symbol: "POL"/);
  assert.doesNotMatch(sendNetworkOptions, /POL:/);
  assert.match(receiveMapping, /symbol === "POL"[\s\S]*value: "polygon"/);
  assert.match(featureSource, /const depositOptions = receiveNetworksForAsset\(asset\)/);
  assert.match(featureSource, /const receiveOptions = receiveNetworksForAsset\(asset\)/);
  const transferStart = featureSource.indexOf('if (active === "Send" || active === "Withdraw")');
  const transferEnd = featureSource.indexOf('if (active === "Deposit")', transferStart);
  const transferFlow = featureSource.slice(transferStart, transferEnd);
  assert.match(transferFlow, /const networkOptions = networksForAsset\(asset\)/);
});

test("Activity Trace opens real Polygon transaction hashes on Polygonscan", () => {
  const source = readFileSync(new URL("./ActivityTrace.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(network === "polygon"\) return evmHash \? "https:\/\/polygonscan\.com\/tx\//);
  assert.match(source, /polygon: "Polygon PoS Mainnet"/);
  assert.match(source, /networkLabel\(event\.network\)/);
  assert.ok(source.includes(String.raw`replace(/[\s-]+/g, "_")`));
});


test("Deposit can sync verified incoming chain activity and reload history without fabricating deposit success", () => {
  assert.match(featureSource, /const activeWalletContextRef = useRef\(activeWalletId\)/);
  assert.match(featureSource, /const requestedWalletId = activeWalletContextRef\.current/);
  assert.match(featureSource, /async function syncDepositHistory\(\)/);
  const start = featureSource.indexOf("async function syncDepositHistory()");
  const end = featureSource.indexOf("async function verifyDevnetDeposit()", start);
  const syncFlow = featureSource.slice(start, end);
  assert.match(syncFlow, /\/api\/v1\/transactions\/sync/);
  assert.match(syncFlow, /headers: await walletAuthHeaders\(accessToken\)/);
  assert.match(syncFlow, /requestedWalletId !== activeWalletContextRef\.current/);
  assert.match(syncFlow, /setSyncBusy\(false\)/);
  assert.match(syncFlow, /Array\.isArray\(data\.imported\)/);
  assert.match(syncFlow, /Array\.isArray\(data\.transactions\)/);
  assert.match(syncFlow, /onTransactionsUpdated\?\.\(data\.transactions\)/);
  assert.match(syncFlow, /await loadTransactionHistory\(\{ offset: 0, append: false \}\)/);
  assert.match(syncFlow, /Review each saved status and confirmation count below/);
  assert.match(syncFlow, /does not prove that no deposit exists/);
  assert.doesNotMatch(syncFlow, /Deposit confirmed|Deposit completed successfully/);

  const depositStart = featureSource.indexOf('if (active === "Deposit")');
  const receiveStart = featureSource.indexOf('if (active === "Receive")', depositStart);
  const depositFlow = featureSource.slice(depositStart, receiveStart);
  assert.match(depositFlow, /onClick=\{syncDepositHistory\}/);
  assert.match(depositFlow, /Sync incoming transaction history/);
  assert.match(depositFlow, /A successful sync request alone does not confirm a deposit/);
});


test("Transactions sync and settlement use refreshed wallet auth and ignore stale wallet responses", () => {
  const start = featureSource.indexOf('if (active === "Transactions")');
  const end = featureSource.indexOf('const refreshPortfolioBalances = async', start);
  const source = featureSource.slice(start, end);
  assert.ok(start >= 0 && end > start, "Transactions view and actions must remain present");

  const settleStart = source.indexOf("async function settleTransaction(transaction)");
  const syncStart = source.indexOf("async function syncTransactions()", settleStart);
  const viewStart = source.indexOf("return <section className=", syncStart);
  const settle = source.slice(settleStart, syncStart);
  const sync = source.slice(syncStart, viewStart);

  assert.match(settle, /const requestedWalletId = activeWalletContextRef\.current/);
  assert.match(settle, /const actionGeneration = \+\+transactionActionGenerationRef\.current/);
  assert.match(settle, /headers: await walletAuthHeaders\(accessToken, \{ "Content-Type": "application\/json" \}\)/);
  assert.match(settle, /requestedWalletId !== activeWalletContextRef\.current/);
  assert.match(settle, /typeof data\.status !== "string"/);
  assert.match(settle, /await loadTransactionHistory\(\{ offset: 0, append: false \}\)/);
  assert.doesNotMatch(settle, /Authorization: "Bearer " \+ accessToken/);

  assert.match(sync, /const requestedWalletId = activeWalletContextRef\.current/);
  assert.match(sync, /const actionGeneration = \+\+transactionActionGenerationRef\.current/);
  assert.match(sync, /headers: await walletAuthHeaders\(accessToken\)/);
  assert.match(sync, /requestedWalletId !== activeWalletContextRef\.current/);
  assert.match(sync, /!Array\.isArray\(data\.imported\) \|\| !Array\.isArray\(data\.transactions\)/);
  assert.match(sync, /await loadTransactionHistory\(\{ offset: 0, append: false \}\)/);
  assert.match(sync, /if \(actionGeneration === transactionActionGenerationRef\.current\) setSyncBusy\(false\)/);
  assert.doesNotMatch(sync, /Authorization: "Bearer " \+ accessToken/);
});


test("Send and Withdraw destination validation is network-specific and fails closed", () => {
  assert.match(featureSource, /validateTransferDestination\(network, destination\)/);
  assert.match(featureSource, /destinationLooksValid \? "Address format looks valid"/);
  assert.match(featureSource, /disabled=\{busy \|\| !amount[\s\S]*?\|\| !destinationLooksValid/);
});


test("Receive and Deposit load addresses only from the selected wallet and reject mismatched responses", () => {
  const start = featureSource.indexOf('if (active !== "Receive" && active !== "Deposit") return;');
  const end = featureSource.indexOf("function persistExternalConnection", start);
  const loader = featureSource.slice(start, end);
  assert.ok(start >= 0 && end > start, "Receive/Deposit address loader must exist");
  assert.match(loader, /\/api\/v1\/wallets\/" \+ encodeURIComponent\(activeWalletId\) \+ "\/addresses/);
  assert.match(loader, /String\(data\.wallet_id \|\| ""\) !== String\(activeWalletId\)/);
  assert.match(loader, /if \(!Array\.isArray\(data\.addresses\)\)/);
  assert.doesNotMatch(loader, /\/api\/v1\/wallet\/addresses/);
  assert.match(loader, /getLocalReceiveAddresses\(activeWalletId, accountUserId\)/);
});


test("Receive and Deposit show ownership verification before users rely on a receiving address", () => {
  const depositStart = featureSource.indexOf('if (active === "Deposit")');
  const receiveStart = featureSource.indexOf('if (active === "Receive")', depositStart);
  const receiveEnd = featureSource.indexOf('if (active === "Send" || active === "Withdraw")', receiveStart);
  const depositFlow = featureSource.slice(depositStart, receiveStart);
  const receiveFlow = featureSource.slice(receiveStart, receiveEnd);
  for (const flow of [depositFlow, receiveFlow]) {
    assert.match(flow, /item\.ownership_verified === true/);
    assert.match(flow, /Ownership verified · eligible for verified deposit sync/);
    assert.match(flow, /Ownership not verified by server · this address is not included in verified deposit sync/);
  }
  assert.match(featureSource, /ownership_verified === true/);
});

test("wallet list validation requires unique wallet IDs and a canonical active wallet", () => {
  assert.equal(validateWalletListResponse({ wallets: [{ id: "a" }, { id: "b", active: true }] }).activeWalletId, "b");
  assert.equal(validateWalletListResponse({ wallets: [{ id: "a" }, { id: "b" }], active_wallet_id: "a" }).activeWalletId, "a");
  assert.throws(() => validateWalletListResponse({ wallets: null }), /invalid wallet list/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "a" }, { id: "a" }] }), /duplicate wallet ID/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "a" }], active_wallet_id: "foreign" }), /not present in the wallet list/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "a", active: true }, { id: "b", active: true }] }), /conflicting active wallets/);
  assert.throws(() => validateWalletListResponse({ wallets: [{ id: "a", active: true }, { id: "b", active: false }], active_wallet_id: "b" }), /conflicting active wallet selections/);
});
test("WalletManager rejects malformed wallet lists instead of treating them as an empty account", () => {
  const start = featureSource.indexOf("const loadWallets = async");
  const end = featureSource.indexOf("useEffect(() => {", start);
  const loader = featureSource.slice(start, end);
  assert.match(loader, /validateWalletListResponse\(data\)/);
  assert.match(loader, /setWallets\(nextWallets\)/);
  assert.match(loader, /setWalletId\(activeId\)/);
  assert.doesNotMatch(loader, /Array\.isArray\(data\.wallets\) \? data\.wallets : \[\]/);
});

test("wallet creation validates the canonical server wallet before linking local recovery material", () => {
  const helper = readFileSync(new URL("./wallet-create-response.js", import.meta.url), "utf8");
  assert.match(walletVaultSource, /validateWalletCreateResponse\(profile, localEntry\.name\)/);
  assert.match(walletVaultSource, /const serverWalletId = createdWallet\.id/);
  assert.match(walletVaultSource, /const serverWalletNumber = createdWallet\.walletNumber/);
  assert.match(helper, /wallet\.active !== true/);
  assert.match(helper, /wallet_number/);
});

test("imported wallet attachment validates canonical server profile before linking local vault entry", () => {
  const start = walletVaultSource.indexOf("async function attachSelectedWalletToAccount()");
  const end = walletVaultSource.indexOf("async function verifySelectedWalletAddresses()", start);
  const attach = walletVaultSource.slice(start, end);
  assert.match(attach, /validateWalletCreateResponse\(profile, entry\.name \|\| "Imported wallet"\)/);
  assert.match(attach, /const serverWalletId = createdWallet\.id/);
  assert.match(attach, /const serverWalletNumber = createdWallet\.walletNumber/);
  assert.doesNotMatch(attach, /profile\.wallet\?\.wallet_number \|\| entry\.walletNumber/);
});


test("wallet page deep links accept only known sidebar destinations", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  assert.equal(resolveWalletPageFromHash("#Portfolio", pages), "Portfolio");
  assert.equal(resolveWalletPageFromHash("#Help%20%26%20Docs", pages), "Help & Docs");
  assert.equal(resolveWalletPageFromHash("#Unknown%20Page", pages), "");
  assert.equal(resolveWalletPageFromHash("#%E0%A4%A", pages), "");
});

test("saved wallet page state is isolated by authenticated account", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  const values = new Map([
    ["ww_active_page_v1:user_a", "Wallets"],
    ["ww_active_page_v1:user_b", "Transactions"],
    ["ww_active_page", "Admin Editor"],
  ]);
  const storage = { getItem: key => values.get(key) || null };
  assert.equal(walletPageStorageKey("user_a"), "ww_active_page_v1:user_a");
  assert.equal(readAccountWalletPage(storage, "user_a", pages), "Wallets");
  assert.equal(readAccountWalletPage(storage, "user_b", pages), "Transactions");
  assert.equal(readAccountWalletPage(storage, "", pages), "Dashboard");
  assert.equal(readAccountWalletPage(storage, "user_c", pages), "Dashboard");
});

test("a valid deep link takes precedence over that account's saved page", () => {
  const pages = Object.values(WALLET_NAVIGATION).flat();
  const storage = { getItem: () => "Wallets" };
  assert.equal(readAccountWalletPage(storage, "user_a", pages, "#Transactions"), "Transactions");
  assert.equal(readAccountWalletPage(storage, "user_a", pages, "#Not-A-Page"), "Wallets");
});


test("WalletVault bounds API and backup network requests", () => {
  assert.ok(walletVaultSource.includes("WALLET_VAULT_REQUEST_TIMEOUT_MS = 20000"));
  assert.ok(walletVaultSource.includes("async function fetchWithTimeout"));
  assert.ok(walletVaultSource.includes("controller.abort()"));
  assert.ok(walletVaultSource.includes("timed out after 20 seconds"));
  assert.equal((walletVaultSource.match(/\bfetch\(/g) || []).length, 1, "only the timeout helper may call fetch directly");
  assert.ok(walletVaultSource.includes('fetchWithTimeout(apiBaseUrl + "/api/v1/wallets"'));
  assert.ok(walletVaultSource.includes('fetchWithTimeout("https://www.googleapis.com/drive/v3/files?'));
});


test("Transactions bounds activity-trace requests and keeps timeout failures explicit", () => {
  assert.match(activityTraceSource, /new AbortController\(\)/);
  assert.match(activityTraceSource, /setTimeout\(\(\) => controller\.abort\(\), 20000\)/);
  assert.match(activityTraceSource, /signal: controller\.signal/);
  assert.match(activityTraceSource, /clearTimeout\(timeoutId\)/);
  assert.match(activityTraceSource, /Wallet activity request timed out after 20 seconds/);
  assert.match(activityTraceSource, /Activity remains unavailable/);
});

test("Dashboard active-wallet list and switch requests have bounded timeout handling", () => {
  assert.ok(dashboardWalletPanelSource.includes("DASHBOARD_WALLET_REQUEST_TIMEOUT_MS = 20000"));
  assert.ok(dashboardWalletPanelSource.includes("async function fetchDashboardWalletWithTimeout("));
  const helperStart = dashboardWalletPanelSource.indexOf("async function fetchDashboardWalletWithTimeout");
  const helperEnd = dashboardWalletPanelSource.indexOf("\n  useEffect(", helperStart);
  const helper = dashboardWalletPanelSource.slice(helperStart, helperEnd);
  for (const expected of [
    "new AbortController()",
    "controller.abort()",
    "signal: controller.signal",
    "await response.json()",
    "timed out after 20 seconds",
    "Wallet state is unavailable; retry",
    "window.clearTimeout(timeoutId)",
  ]) assert.ok(helper.includes(expected), "timeout helper must include " + expected);
  assert.equal(dashboardWalletPanelSource.split("fetchDashboardWalletWithTimeout(").length - 1, 3,
    "wallet list and active-wallet switch must both use the shared timeout helper");
  assert.equal(dashboardWalletPanelSource.split("fetch(").length - 1, 1,
    "only the timeout helper may call fetch directly");
});

test("Portfolio balance and price refresh requests abort after 20 seconds", () => {
  assert.ok(portfolioRefreshSource.includes("PORTFOLIO_REFRESH_REQUEST_TIMEOUT_MS = 20000"));
  assert.ok(portfolioRefreshSource.includes("async function fetchPortfolioRefreshWithTimeout("));
  const helperStart = portfolioRefreshSource.indexOf("async function fetchPortfolioRefreshWithTimeout");
  const helperEnd = portfolioRefreshSource.indexOf("const WALLET_LIST_REQUEST_TIMEOUT_MS", helperStart);
  const helper = portfolioRefreshSource.slice(helperStart, helperEnd);
  for (const expected of [
    "new AbortController()",
    "controller.abort()",
    "signal: controller.signal",
    "await response.json()",
    "timed out after 20 seconds",
    "Portfolio data is unavailable; retry",
    "window.clearTimeout(timeoutId)",
  ]) assert.ok(helper.includes(expected), "portfolio timeout helper must include " + expected);
  assert.equal((portfolioRefreshSource.split("fetchPortfolioRefreshWithTimeout(").slice(1)).length, 3,
    "both balance and price refresh operations must use the timeout helper");
  assert.ok(portfolioRefreshSource.includes('"Portfolio balance refresh"'));
  assert.ok(portfolioRefreshSource.includes('"Portfolio price refresh"'));
  assert.ok(portfolioRefreshSource.includes("market prices are unavailable"));
});

test("dashboard market price requests abort after 20 seconds including JSON parsing", () => {
  assert.ok(appSource.includes("MARKET_PRICE_REQUEST_TIMEOUT_MS = 20000"));
  const helperStart = appSource.indexOf("async function fetchMarketPricesWithTimeout");
  const helperEnd = appSource.indexOf("const BALANCE_VERIFICATION_TIMEOUT_MS", helperStart);
  const helper = appSource.slice(helperStart, helperEnd);
  for (const expected of [
    "new AbortController()",
    "controller.abort()",
    "signal: controller.signal",
    "await response.json()",
    "Market price request timed out after 20 seconds",
    "Last verified quotes are preserved",
    "window.clearTimeout(timeoutId)",
  ]) assert.ok(helper.includes(expected), "market price timeout helper must include " + expected);
  assert.equal((appSource.match(/fetchMarketPricesWithTimeout\(/g) || []).length, 3,
    "manual and automatic market price refreshes must use the bounded helper");
});


test("Dashboard wallet bootstrap and activity requests abort after 20 seconds including JSON parsing", () => {
  assert.ok(appSource.includes("DASHBOARD_BOOTSTRAP_REQUEST_TIMEOUT_MS = 20000"));
  const helperStart = appSource.indexOf("async function fetchDashboardBootstrapWithTimeout");
  const helperEnd = appSource.indexOf("const MARKET_PRICE_REQUEST_TIMEOUT_MS", helperStart);
  const helper = appSource.slice(helperStart, helperEnd);
  for (const expected of [
    "new AbortController()",
    "controller.abort()",
    "signal: controller.signal",
    "await response.json()",
    "timed out after 20 seconds",
    "Existing verified wallet and activity data are preserved",
    "window.clearTimeout(timeoutId)",
  ]) assert.ok(helper.includes(expected), "dashboard bootstrap timeout helper must include " + expected);
  for (const expected of [
    '/api/v1/wallet',
    '/api/v1/wallet/refresh',
    '/api/v1/prices/refresh',
    '/api/v1/wallet/connect',
    '/api/v1/transactions',
    '/api/v1/transactions/sync',
  ]) assert.ok(appSource.includes(expected), "expected bounded dashboard endpoint " + expected);
  assert.equal((appSource.match(/fetchDashboardBootstrapWithTimeout\(/g) || []).length, 7,
    "saved wallet, chain sync, price refresh, connection status, history and live sync must use the bounded helper");
});
