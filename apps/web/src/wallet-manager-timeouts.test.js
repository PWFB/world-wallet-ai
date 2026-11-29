import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./FeaturePage.jsx", import.meta.url), "utf8");

test("wallet create, switch, and active refresh use the bounded mutation helper", () => {
  assert.match(source, /const WALLET_MUTATION_REQUEST_TIMEOUT_MS = 20000/);
  assert.match(source, /async function fetchWalletMutationWithTimeout\(/);
  assert.match(source, /fetchWalletMutationWithTimeout\(apiBaseUrl \+ "\/api\/v1\/wallets"/);
  assert.match(source, /fetchWalletMutationWithTimeout\(apiBaseUrl \+ "\/api\/v1\/wallets\/active"/);
  assert.match(source, /fetchWalletMutationWithTimeout\(apiBaseUrl \+ "\/api\/v1\/wallet\/refresh"/);
});

test("timed-out wallet mutations warn that server outcome may be unknown before retry", () => {
  const start = source.indexOf("async function fetchWalletMutationWithTimeout");
  const end = source.indexOf("const WALLET_ADDRESS_BALANCE_TIMEOUT_MS", start);
  const helper = source.slice(start, end);
  assert.match(helper, /controller\.abort\(\)/);
  assert.match(helper, /response\.json\(\)\.catch\(\(\) => \(\{\}\)\)/);
  assert.match(helper, /outcome may be unknown/);
  assert.match(helper, /refresh Wallets before retrying/);
  assert.match(helper, /window\.clearTimeout\(timeoutId\)/);
});
