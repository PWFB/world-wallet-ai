export function resolveWalletPageFromHash(hash, pages) {
  const allowed = new Set(Array.isArray(pages) ? pages.filter(value => typeof value === "string" && value.trim()) : []);
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return "";
  let page = raw;
  try { page = decodeURIComponent(raw); } catch { return ""; }
  return allowed.has(page) ? page : "";
}

export function walletPageStorageKey(accountUserId) {
  const accountId = String(accountUserId || "").trim();
  return accountId ? "ww_active_page_v1:" + encodeURIComponent(accountId) : "";
}

export function readAccountWalletPage(storage, accountUserId, pages, hash = "") {
  const fromHash = resolveWalletPageFromHash(hash, pages);
  if (fromHash) return fromHash;
  const key = walletPageStorageKey(accountUserId);
  if (!key || !storage || typeof storage.getItem !== "function") return "Dashboard";
  const saved = storage.getItem(key);
  return Array.isArray(pages) && pages.includes(saved) ? saved : "Dashboard";
}
