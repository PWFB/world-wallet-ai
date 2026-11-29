import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./DashboardWalletPanel.jsx", import.meta.url), "utf8");

test("Dashboard active wallet list is never seeded from a browser-global account cache", () => {
  assert.match(source, /const \[wallets, setWallets\] = useState\(\[\]\)/);
  assert.match(source, /const \[activeWalletId, setActiveWalletId\] = useState\(""\)/);
  assert.doesNotMatch(source, /world_wallet_last_confirmed_wallet_list_v1/);
  assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem)/);
});

test("a successful empty wallet response clears the active wallet selector", () => {
  const loadStart = source.indexOf("const loadWallets = useCallback");
  const loadEnd = source.indexOf("useEffect(() => { loadWallets();", loadStart);
  const loader = source.slice(loadStart, loadEnd);
  assert.match(loader, /const nextWallets = Array\.isArray\(data\.wallets\) \? data\.wallets : \[\]/);
  assert.match(loader, /setWallets\(nextWallets\)/);
  assert.match(loader, /setActiveWalletId\(serverActiveId\)/);
  assert.doesNotMatch(loader, /if \(nextWallets\.length\)/);
});

test("missing authentication clears the visible wallet selection", () => {
  const loadStart = source.indexOf("const loadWallets = useCallback");
  const loadEnd = source.indexOf("setLoading(true)", loadStart);
  const guard = source.slice(loadStart, loadEnd);
  assert.match(guard, /if \(!accessToken\)/);
  assert.match(guard, /setWallets\(\[\]\)/);
  assert.match(guard, /setActiveWalletId\(""\)/);
});
