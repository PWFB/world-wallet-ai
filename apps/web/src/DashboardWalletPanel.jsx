import { useCallback, useEffect, useMemo, useState } from "react";
import "./DashboardWalletPanel.css";

function readCachedDashboardWallets(accountUserId) {
  if (!accountUserId) return [];
  try {
    const cached = JSON.parse(localStorage.getItem("world_wallet_dashboard_wallets_v1:" + accountUserId) || "[]");
    if (!Array.isArray(cached)) return [];
    return cached.filter(item => item && (typeof item.id === "string" || typeof item.id === "number"))
      .map(item => ({
        id: String(item.id),
        name: typeof item.name === "string" ? item.name : "Wallet",
        wallet_number: item.wallet_number == null ? null : String(item.wallet_number),
        active: item.active === true,
      }));
  } catch {
    return [];
  }
}

export default function DashboardWalletPanel({ accessToken, apiBaseUrl, accountUserId = "", onWalletSwitched }) {
  // Hydrate only this account's last server-confirmed wallet labels. The
  // authenticated server list below remains authoritative and replaces cache.
  const [wallets, setWallets] = useState(() => readCachedDashboardWallets(accountUserId));
  const [activeWalletId, setActiveWalletId] = useState(() => {
    const cached = readCachedDashboardWallets(accountUserId);
    return String(cached.find(item => item.active)?.id || cached[0]?.id || "");
  });
  const [walletListLoaded, setWalletListLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const authHeaders = useMemo(() => ({ Authorization: "Bearer " + accessToken }), [accessToken]);

  const DASHBOARD_WALLET_REQUEST_TIMEOUT_MS = 20000;

  async function fetchDashboardWalletWithTimeout(url, options = {}, operation = "Dashboard wallet request") {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), DASHBOARD_WALLET_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    } catch (err) {
      if (controller.signal.aborted) {
        throw new Error(operation + " timed out after 20 seconds. Wallet state is unavailable; retry when the API connection is stable.");
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  const loadWallets = useCallback(async () => {
    if (!accessToken) {
      setWallets([]);
      setActiveWalletId("");
      setWalletListLoaded(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { response, data } = await fetchDashboardWalletWithTimeout(
        apiBaseUrl + "/api/v1/wallets",
        { headers: authHeaders },
        "Dashboard wallet list request"
      );
      if (!response.ok) throw new Error(data.detail || "Unable to load wallet profiles.");
      const nextWallets = Array.isArray(data.wallets) ? data.wallets : [];
      // The authenticated server response is authoritative, including an empty
      // list. Never retain a previous account's wallets after a confirmed empty result.
      setWallets(nextWallets);
      const serverActiveId = data.active_wallet_id || nextWallets.find(item => item.active)?.id || "";
      setActiveWalletId(String(serverActiveId || ""));
      setWalletListLoaded(true);
      if (accountUserId) {
        try {
          localStorage.setItem("world_wallet_dashboard_wallets_v1:" + accountUserId, JSON.stringify(nextWallets.map(item => ({
            id: String(item.id),
            name: typeof item.name === "string" ? item.name : "Wallet",
            wallet_number: item.wallet_number == null ? null : String(item.wallet_number),
            active: String(item.id) === String(serverActiveId),
          }))));
        } catch {}
      }
    } catch (err) {
      // Keep only this mounted session's last server-confirmed selection on transient failure.
      setError(err.message || "Wallet data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, apiBaseUrl, authHeaders, accountUserId]);

  useEffect(() => {
    setWalletListLoaded(false);
    const cached = readCachedDashboardWallets(accountUserId);
    setWallets(cached);
    setActiveWalletId(String(cached.find(item => item.active)?.id || cached[0]?.id || ""));
  }, [accountUserId]);

  useEffect(() => { loadWallets(); }, [loadWallets]);

  async function switchWallet(nextId) {
    if (!nextId || nextId === activeWalletId) return;
    setSaving(true);
    setError("");
    try {
      const { response, data } = await fetchDashboardWalletWithTimeout(
        apiBaseUrl + "/api/v1/wallets/active",
        {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ wallet_id: nextId }),
        },
        "Dashboard wallet switch request"
      );
      if (!response.ok) throw new Error(data.detail || "Wallet switch failed.");
      const confirmedActiveId = data.active_wallet_id || nextId;
      // Switch the visible selection immediately; do not wait for a second list
      // request that may briefly return an older snapshot.
      setActiveWalletId(confirmedActiveId);
      setWallets(current => current.map(item => ({ ...item, active: String(item.id) === String(confirmedActiveId) })));
      await loadWallets();
      if (onWalletSwitched) await onWalletSwitched();
    } catch (err) {
      setError(err.message || "Wallet switch failed.");
    } finally {
      setSaving(false);
    }
  }

  const activeWallet = wallets.find(item => String(item.id) === String(activeWalletId)) || wallets.find(item => item.active) || null;

  return <div className="dashboard-active-wallet" aria-label="Active wallet selector">
    <label className="dashboard-active-wallet-label" htmlFor="dashboard-active-wallet-select">Active wallet</label>
    <div className="dashboard-active-wallet-row">
      <select id="dashboard-active-wallet-select" value={activeWalletId} disabled={loading || saving || !wallets.length}
        onChange={event => switchWallet(event.target.value)} aria-label="Choose active wallet">
        {!wallets.length && <option value="">No wallet available</option>}
        {wallets.map(item => <option value={item.id} key={item.id}>{item.name || "Wallet"}{item.wallet_number ? " · ID " + item.wallet_number : ""}{String(item.id) === String(activeWalletId) ? " · Active" : ""}</option>)}
      </select>
      <span className="dashboard-active-wallet-status">{saving ? "Switching…" : activeWallet ? (activeWallet.name || "Wallet") + (activeWallet.wallet_number ? " · ID " + activeWallet.wallet_number : " · Legacy wallet ID") : loading ? "Loading wallet…" : "No active wallet"}</span>
      {activeWallet?.wallet_number && <button type="button" className="dashboard-wallet-id-copy" onClick={() => navigator.clipboard?.writeText(String(activeWallet.wallet_number))} aria-label={"Copy wallet ID " + activeWallet.wallet_number} title="Copy 11-digit wallet ID">Copy ID</button>}
    </div>
    {error && <p className="dashboard-active-wallet-error" role="alert">{error}</p>}
  </div>;
}
