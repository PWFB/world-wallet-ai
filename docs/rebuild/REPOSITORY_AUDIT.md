# World Wallet AI — Repository Audit

Audit date: 2026-12-05  
Repository: `PWFB/world-wallet-ai`  
Audited ref: `main` at `0d4a427e17fe3ad78688db49bced398f06d4cd7d`  
Scope: read-only repository, CI, and deployment metadata inspection. No production data or secrets were accessed.

## Executive summary

World Wallet AI is a working but heavily consolidated monorepo. It already contains substantial product functionality, security controls, wallet integrations, native Android code, CI coverage, and a production data model. A clean rebuild should therefore be an incremental architectural replacement that preserves existing contracts and data, not a destructive rewrite.

The highest engineering risks are:
1. The API is concentrated in an approximately 11,474-line, 602 KB `services/api/main.py`.
2. The React application is concentrated in a 2,890-line, approximately 199 KB `App.jsx`, with very large feature and style files.
3. Database schema creation and additive alterations are executed by `init_db()` during API startup; no standalone versioned migration directory was found in the repository tree.
4. Production deployment targets are split across Render and Vercel, and the latest Render deploys observed were behind the audited GitHub `main` commit.
5. The default API CORS allowlist explicitly includes Render and local/native origins, but not the Vercel frontend origin. The production frontend must use one canonical origin or the Vercel origin must be explicitly allowlisted and tested.

## Repository inventory

- Public GitHub repository; default branch `main`; repository access includes admin/push permissions.
- Root monorepo contains `apps/web`, `apps/android-aptido`, `services/api`, `services/auth`, `services/wallet`, `services/ai`, `packages/shared`, `contracts`, `deployments`, `infrastructure`, `docs`, and GitHub Actions workflows.
- Web: React 18, Vite 7, Neon Auth SDK, ethers 6, Solana web3.js, WalletConnect, and Capacitor 8.
- Android: native Kotlin application sources include `MainActivity.kt`, `SelfCustodyWalletEngine.kt`, and `BinanceWalletBridge.kt`.
- Backend: FastAPI, PostgreSQL via psycopg/psycopg-pool, httpx, PyJWT/JWKS validation, Google auth, EVM and Solana libraries.
- The `services/auth`, `services/wallet`, `services/ai`, and `packages/shared` directories currently contain README-level placeholders rather than complete independently implemented services/packages.
- No dedicated `migrations/` directory or versioned schema migration files were found in the recursive repository tree.

## Frontend findings

| Area | Current evidence |
|---|---|
| Main shell | `apps/web/src/App.jsx`: 2,890 lines, about 199 KB |
| Main styles | `apps/web/src/App.css`: about 186 KB |
| Feature page | `apps/web/src/FeaturePage.jsx`: about 355 KB |
| Wallet vault | `apps/web/src/WalletVault.jsx`: about 108 KB |
| Auth client | `apps/web/src/auth-client.js`: Neon Auth SDK and cookie-based token retrieval |
| Navigation | Dedicated navigation and wallet-page-navigation modules with regression tests |
| Build | Vite production build; build also prepares the BALMZ EVM artifact and WalletConnect license |
| Mobile | Capacitor configuration plus a separate native Android application |

The web shell owns authentication, session restoration, PIN gate, dashboard state, wallet loading, portfolio/market refresh, navigation, and many other concerns. The target architecture should split route-level screens, domain state, API clients, auth/session orchestration, design-system components, and wallet adapters. Existing tested wallet helpers should be retained and moved, not rewritten without equivalent tests.

## Backend/API findings

- `services/api/main.py`: 11,474 lines, approximately 602 KB.
- 127 FastAPI route decorators were found in the current file.
- The API includes authentication, PIN/device sessions, wallet/profile, addresses and ownership challenges, balances, transactions, receipts, portfolio, price data, admin, announcements, GitHub integration, BALMZ presale, allocation, delivery, and operational endpoints.
- Supporting modules already extracted include `wallet_workflows.py`, `balmz_delivery.py`, `balmz_presale_settlement.py`, `bankconnect.py`, and `market_price_cache.py`.
- Backend dependencies are pinned in `services/api/requirements.txt`; Render starts the API with Uvicorn and `--app-dir services/api`.

Target modules should be extracted behind stable contracts in small, testable steps: identity/auth, PIN/session security, users, wallet profiles, addresses/ownership, assets/balances, transactions/receipts, pricing/portfolio, integrations, AI, admin/audit, and BALMZ lifecycle. Avoid a flag-day replacement of all 127 routes.

## Authentication and security baseline

- Neon Auth is the identity provider; the API validates Neon JWTs using the configured JWKS client and an algorithm allowlist.
- Password login is relayed through `POST /api/v1/auth/neon/password`; after Neon accepts the credentials, the API requires an existing approved World Wallet user profile before provisioning/repairing the wallet identity.
- The Neon pre-create webhook handles `user.before_create` and allows creation only when the email already maps to an approved World Wallet profile. Unknown accounts are denied with a registration-closed response.
- `POST /api/v1/auth/neon/register` remains present as a route but is explicitly documented as closed; it must remain closed.
- Wallet API access requires a `wwpin_` session. PIN session tokens are stored hashed in `wallet_security_pin_sessions_v2`, with expiry, revocation, and session type. A separate device session supports saved-device PIN entry but does not itself authorize wallet API calls.
- PIN enrollment/verification uses a six-digit PIN, salted hash storage, failed-attempt tracking, and lockout state.
- Admin and sensitive wallet actions must retain server-side authorization and audit trails; frontend visibility alone is not authorization.
- Do not alter Neon provider settings, trusted origins, webhook signing configuration, admin identity, or secret values as part of the architectural refactor without a separate reviewed change.

### CORS and login-origin risk

The current default `TRUSTED_ORIGINS` contains the active Render frontend, the legacy Render frontend, localhost development origins, and explicit Capacitor/Ionic origins. The default list does not include `https://world-wallet-ai.vercel.app`. If users access the Vercel frontend while it calls the Render API, browser preflight may fail. Resolve this by selecting the canonical production frontend origin and explicitly testing preflight and POST from that exact origin; do not use wildcard CORS.

## Database and persistence findings

- The backend uses PostgreSQL and creates/updates schema in `init_db()`, called during FastAPI startup.
- The initializer serializes DDL with a PostgreSQL advisory transaction lock and applies additive `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` operations.
- 35 table declarations were found, including users, wallets, assets, wallet addresses, ownership challenges, PIN and device sessions, transactions, receipts, mining ledger, audit events, announcements, idempotency, chain cursors, treasury ownership proofs, presale intents/allocations, delivery attempts, and Solana Devnet deposits.
- Existing wallet address primary-key handling and multiple-address/ownership support require special migration care.
- There is no standalone migration history in the repository tree. Before any schema redesign, establish a versioned migration baseline against a production schema snapshot, add preflight/backup/rollback procedures, and prove old and new application versions can safely run during a rolling deployment.
- Never reset, truncate, reseed, or recreate production user/wallet/accounting tables to facilitate a new UI or API.

## Blockchain and BALMZ safeguards

- The repository records an Ethereum Mainnet BALMZ token at `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40` and vesting contract at `0xF3B2D104138f5087B1CB3cdc56688cD13994E896` in `deployments/balmz-ethereum-mainnet.json`.
- The registry records Ethereum as deployed/verified, BNB Mainnet and Solana Mainnet as pending, and global 31B supply reconciliation as partial.
- The registry states presale payment/delivery, liquidity, listing, and public launch are closed/not authorized.
- Ethereum Mainnet, Sepolia, BNB Mainnet, Solana Mainnet, and Solana Devnet must remain distinct. The Solana Devnet mint must never be presented as a Mainnet asset.
- Existing token/vesting contracts and their evidence are immutable inputs to this application rebuild. No redeployment, mint, transfer, authority change, signing, or broadcast is in scope.

## CI and test baseline

- GitHub Actions includes a full API unittest suite with PostgreSQL service, Python compilation, web tests/build, Android build, BALMZ contract workflows, and wallet tooling workflows.
- On the audited `main` commit `0d4a427`, the `World Wallet AI CI` run completed successfully; the web-build and live-price regression workflows also completed successfully. Android APT workflow completed successfully.
- The login-page PR #516 was merged into `main`; its dedicated CI/web build completed successfully.
- The rebuild-plan branch CI run `47488980611` was in progress at audit time: the web build and frontend regression suites had succeeded; the API regression suite was still running. No conclusion is claimed for the unfinished API job.
- Existing tests cover authentication signup guards, trusted origins, PIN sessions, wallet safety, address ownership, verified balances, EVM/Solana network guards, presale concurrency, delivery, and supply reconciliation.
- A baseline test pass is not proof of production browser login, authenticated wallet flows, or live database correctness. Those require explicit staging end-to-end tests.

## Deployment inventory and drift

Render services are configured to auto-deploy from `main`:
- Backend: `world-wallet-ai-backend`, `https://world-wallet-ai-backend-7mcd.onrender.com`.
- Frontend: `world-wallet-ai-frontend`, `https://world-wallet-ai-frontend-5ucs.onrender.com`.

At audit time, the latest live Render backend and frontend deployments both referenced commit `0c5e6757d13bac3c7378e7671d6a548579ae97a7`, which predates audited `main` commit `0d4a427e17fe3ad78688db49bced398f06d4cd7d). This is deployment drift; do not assume the latest GitHub commit is running on Render.

GitHub deployment statuses for `0d4a427` showed the Vercel frontend project deployment as successful, while the Vercel backend and another Vercel project check were still pending at the time of inspection. The aggregate Vercel deployments status reported affected projects deployed. Reconcile actual active domains and service targets before the next production rollout.

Environment variable values were not inspected or copied. A safe inventory should record only variable names and presence/absence.

## Recommended target architecture

1. **Web app:** feature-oriented React application with a design system, route-level lazy screens, typed API client, auth/session provider, and explicit domain state boundaries.
2. **API:** modular FastAPI routers and service layer with stable request/response schemas; preserve existing route paths while migrating implementation behind them.
3. **Data:** versioned PostgreSQL migrations, explicit repositories, transaction boundaries, idempotency, and compatibility tests.
4. **Identity:** Neon Auth remains authoritative; approved-profile gate and closed registration remain server-enforced; six-digit PIN remains a separate wallet authorization gate.
5. **Wallet:** chain-specific adapters for EVM and Solana; all signing remains user-controlled; chain identity and ownership verification are required for sensitive actions.
6. **AI and subscriptions:** isolated provider routing, quotas, usage accounting, billing entitlements, secret redaction, and provider-failure handling.
7. **Operations:** one documented canonical production topology, health/readiness checks, structured logs, alerting, staged rollout, and rollback runbooks.

## Immediate implementation order

1. Finish and archive this read-only audit and record current commit/deployment baseline.
2. Build a route-to-feature-to-API-to-table map and establish critical end-to-end tests before moving code.
3. Extract shared API clients, auth/session orchestration, UI tokens, and API router modules without changing behavior.
4. Introduce versioned migration tooling and test it on a production-like database snapshot; do not apply destructive changes to production.
5. Replace frontend shell/features incrementally, retaining all existing security and wallet helper tests.
6. Complete staging tests for approved login, closed signup, PIN flow, wallet ownership, verified balances, transactions, admin permissions, and mobile.
7. Reconcile Render/Vercel domains and deployment drift; only then propose a production rollout.

## Explicitly out of scope

- Disabling or replacing the live production system before a verified cutover.
- Changing or deleting production users, account approvals, wallet records, balances, PIN enrollments, sessions, or audit history.
- Rotating or overwriting production secrets without a separately approved plan.
- Reopening public registration.
- Deploying, minting, transferring, listing, or launching BALMZ.
- Claiming balances, prices, chain status, or explorer verification without fresh evidence.
