# World Wallet AI — Feature, API, and Data Ownership Map

Audit base: `main` at `0d4a427e17fe3ad78688db49bced398f06d4cd7d`  
Prepared on: `rebuild/world-wallet-ai-complete-2026-12-05`

This map is a first-pass source-code inventory, not a claim that every endpoint has been end-to-end validated. The route declarations are currently concentrated in `services/api/main.py`. Keep route paths stable while extracting handlers behind them.

## Domain ownership map

| Domain | Frontend areas | API surface | Existing persistence / source |
|---|---|---|---|
| Identity & account access | App shell, auth client, login and PIN gate | `/api/v1/auth/*`, `/api/v1/security/pin/*`, `/api/v1/auth/me` | Neon Auth identity; `users`; `wallet_security_pins`; `wallet_security_pin_sessions`; `wallet_security_pin_sessions_v2`; `wallet_security_pin_recovery`; `phone_otp_requests` |
| Wallet profiles & addresses | DashboardWalletPanel, WalletVault, WalletWizard, OKXWalletInspector | `/api/v1/wallet*`, `/api/v1/wallets*` | `wallets`; `wallet_addresses`; `wallet_address_challenges`; `address_book`; `api_keys`; `coingecko_api_keys` |
| Assets, balances & portfolio | Dashboard, wallet panels, portfolio/asset views | `/api/v1/assets`; `/api/v1/tokens`; `/api/v1/prices/*`; `/api/v1/portfolio/*`; balance and reconciliation endpoints | `assets`; `token_registry`; `portfolio_performance_snapshots`; verified external RPC/indexer observations |
| Transactions & receipts | Activity, ReceiptCenter, transfer/withdrawal flows | `/api/v1/transactions*`; `/api/v1/transfers`; `/api/v1/withdrawals`; `/api/v1/deposits/*`; `/api/v1/wallet/receipts*` | `transactions`; `wallet_receipts`; `transaction_idempotency`; `chain_sync_cursors`; `wallet_audit_events` |
| BALMZ & mining | BALMZ feature pages, delivery console, mining views, mainnet panels | `/api/v1/balmz/*`; `/api/v1/mining/balmz*` | `balmz_mining_sessions`; `balmz_mining_reward_ledger`; presale tables; delivery attempts; treasury proofs; immutable on-chain contracts |
| Admin & operations | Admin pages, announcements, system status, audit views | `/api/v1/admin/*`; `/api/v1/system/status`; `/api/v1/announcement` | `admin_audit_events`; `wallet_audit_events`; `wallet_announcements`; users and domain-specific tables |
| AI & provider integrations | BalmzAI | `/api/v1/balmz-ai/*`; `/api/v1/internal/balmz-ai/*`; `/api/v1/integrations/gemini/*` | Provider configuration and usage/entitlement data; confirm exact live schema before refactor |
| Tools & explorer | BrowserPage, ContractTools, TokenInteractionAudit | `/api/v1/contracts/*`; `/api/v1/explorer/*`; `/api/v1/tools/*`; provider-key routes | Provider configuration; token interaction/audit sources; chain RPC/explorer evidence |

## Exact existing database table declarations

The current API initializer declares these 35 tables:

- `users`
- `api_keys`
- `coingecko_api_keys`
- `phone_otp_requests`
- `wallet_security_pins`
- `wallet_security_pin_sessions`
- `wallet_security_pin_sessions_v2`
- `wallet_security_pin_recovery`
- `wallets`
- `token_registry`
- `assets`
- `wallet_addresses`
- `wallet_address_challenges`
- `portfolio_performance_snapshots`
- `transactions`
- `address_book`
- `wallet_requests`
- `wallet_receipts`
- `balmz_mining_sessions`
- `balmz_mining_reward_ledger`
- `admin_audit_events`
- `wallet_audit_events`
- `wallet_announcements`
- `accounting_migrations`
- `transaction_idempotency`
- `chain_sync_cursors`
- `balmz_treasury_ownership_challenges`
- `balmz_treasury_ownership_proofs`
- `balmz_presale_allocation_state`
- `balmz_presale_payment_intents`
- `balmz_presale_allocation_ledger`
- `balmz_presale_delivery_attempts`
- `solana_devnet_deposits`
- `github_oauth_states`
- `github_oauth_connections`

This list is a code-derived inventory only. It does not establish production row counts, table sizes, constraints, indexes, or whether every table is currently populated. Before migration work, capture a schema-only production snapshot and verify table/column/index/constraint definitions without exporting user data.

## API route inventory by domain

### Identity & access
- `@app.get("/api/v1/security/pin/session") (main.py:1458)`
- `@app.post("/api/v1/security/pin/device") (main.py:1475)`
- `@app.get("/api/v1/security/pin/device") (main.py:1528)`
- `@app.delete("/api/v1/security/pin/device") (main.py:1551)`
- `@app.get("/api/v1/security/pin/status") (main.py:1579)`
- `@app.post("/api/v1/security/pin/lock") (main.py:1612)`
- `@app.post("/api/v1/security/pin/enroll") (main.py:1632)`
- `@app.post("/api/v1/security/pin/verify") (main.py:1664)`
- `@app.post("/api/v1/security/pin/recovery/request") (main.py:1711)`
- `@app.post("/api/v1/security/pin/recovery/complete") (main.py:1750)`
- `@app.post("/api/v1/auth/neon/webhook") (main.py:1943)`
- `@app.post("/api/v1/auth/login") (main.py:3309)`
- `@app.post("/api/v1/auth/neon/password") (main.py:3319)`
- `@app.post("/api/v1/auth/neon/password/reset/request") (main.py:3328)`
- `@app.post("/api/v1/auth/neon/password/reset") (main.py:3348)`
- `@app.post("/api/v1/auth/neon/register") (main.py:3368)`
- `@app.post("/api/v1/auth/neon/verify-email") (main.py:3374)`
- `@app.post("/api/v1/auth/neon/send-otp") (main.py:3387)`
- `@app.post("/api/v1/auth/neon/otp") (main.py:3396)`
- `@app.post("/api/v1/auth/neon/resend-verification") (main.py:3404)`
- `@app.post("/api/v1/auth/google") (main.py:3414)`
- `@app.get("/api/v1/auth/me") (main.py:3953)`
- `@app.get("/api/v1/integrations/github/status") (main.py:10315)`
- `@app.post("/api/v1/integrations/github/oauth/start") (main.py:10334)`
- `@app.get("/api/v1/integrations/github/oauth/callback") (main.py:10359)`
- `@app.get("/api/v1/integrations/github/repositories") (main.py:10437)`
- `@app.delete("/api/v1/integrations/github") (main.py:10491)`

### Wallet profiles & addresses
- `@app.get("/api/v1/wallet/addresses") (main.py:4561)`
- `@app.get("/api/v1/wallet/signing-config") (main.py:7613)`
- `@app.get("/api/v1/wallets") (main.py:7766)`
- `@app.post("/api/v1/wallets") (main.py:7773)`
- `@app.post("/api/v1/wallets/active") (main.py:7795)`
- `@app.get("/api/v1/wallets/{wallet_id}/addresses") (main.py:7812)`
- `@app.post("/api/v1/wallets/{wallet_id}/addresses") (main.py:7821)`
- `@app.post("/api/v1/wallets/{wallet_id}/addresses/admin-default") (main.py:7848)`
- `@app.post("/api/v1/wallets/{wallet_id}/addresses/challenge") (main.py:7926)`
- `@app.post("/api/v1/wallets/{wallet_id}/addresses/verify") (main.py:8003)`
- `@app.get("/api/v1/wallets/{wallet_id}/addresses/balance") (main.py:8103)`
- `@app.get("/api/v1/wallet/connect") (main.py:8185)`

### Assets, portfolio & pricing
- `@app.get("/api/v1/wallet/balance-verification") (main.py:4549)`
- `@app.get("/api/v1/wallet/reconciliation") (main.py:4567)`
- `@app.get("/api/v1/prices/market") (main.py:6682)`
- `@app.get("/api/v1/prices/history/{symbol}") (main.py:6759)`
- `@app.post("/api/v1/prices/refresh") (main.py:6791)`
- `@app.get("/api/v1/assets") (main.py:7369)`
- `@app.post("/api/v1/portfolio/performance/snapshot") (main.py:7375)`
- `@app.get("/api/v1/portfolio/performance") (main.py:7404)`
- `@app.get("/api/v1/tokens") (main.py:7699)`

### Transactions & receipts
- `@app.post("/api/v1/wallet/receipts") (main.py:4609)`
- `@app.get("/api/v1/wallet/receipts") (main.py:4698)`
- `@app.get("/api/v1/wallet/receipts/{receipt_id}/file") (main.py:4770)`
- `@app.get("/api/v1/wallet/activity-trace") (main.py:4787)`
- `@app.get("/api/v1/transactions") (main.py:7436)`
- `@app.post("/api/v1/transactions/sync") (main.py:7483)`
- `@app.post("/api/v1/transfers") (main.py:9271)`
- `@app.post("/api/v1/withdrawals") (main.py:9329)`
- `@app.post("/api/v1/deposits/solana-devnet/verify") (main.py:9895)`
- `@app.post("/api/v1/transactions/settle") (main.py:10080)`
- `@app.post("/api/v1/transactions/cancel") (main.py:10215)`

### BALMZ, presale & mining
- `@app.post("/api/v1/balmz/presale/intents") (main.py:5728)`
- `@app.post("/api/v1/balmz/presale/settle") (main.py:5781)`
- `@app.post("/api/v1/balmz/presale/delivery/prepare") (main.py:5994)`
- `@app.get("/api/v1/balmz/presale/delivery/{delivery_id}") (main.py:6417)`
- `@app.get("/api/v1/balmz/presale/delivery-status") (main.py:6503)`
- `@app.get("/api/v1/balmz/presale/status") (main.py:6554)`
- `@app.get("/api/v1/mining/balmz") (main.py:8198)`
- `@app.post("/api/v1/mining/balmz/record") (main.py:8266)`
- `@app.post("/api/v1/mining/balmz/start") (main.py:8331)`
- `@app.post("/api/v1/mining/balmz/stop") (main.py:8358)`
- `@app.post("/api/v1/balmz-ai/ask") (main.py:10808)`

### Administration & audit
- `@app.get("/api/v1/wallet/audit") (main.py:4916)`
- `@app.get("/api/v1/admin/balmz/presale/allocation-reconciliation") (main.py:5891)`
- `@app.get("/api/v1/admin/balmz/presale/deliveries") (main.py:6193)`
- `@app.post("/api/v1/admin/balmz/presale/delivery/{delivery_id}/approve") (main.py:6258)`
- `@app.post("/api/v1/admin/balmz/presale/delivery/{delivery_id}/submit") (main.py:6308)`
- `@app.get("/api/v1/system/status") (main.py:6887)`
- `@app.post("/api/v1/admin/balmz/treasury-ownership/challenge") (main.py:6933)`
- `@app.post("/api/v1/admin/balmz/treasury-ownership/verify") (main.py:6967)`
- `@app.get("/api/v1/admin/balmz/treasury-ownership/status") (main.py:7020)`
- `@app.get("/api/v1/announcement") (main.py:7070)`
- `@app.get("/api/v1/admin/overview") (main.py:7081)`
- `@app.get("/api/v1/admin/users") (main.py:7096)`
- `@app.get("/api/v1/admin/roles") (main.py:7123)`
- `@app.get("/api/v1/admin/settings") (main.py:7139)`
- `@app.post("/api/v1/admin/etherscan-provider/test") (main.py:7162)`
- `@app.post("/api/v1/admin/nft-provider/test") (main.py:7211)`
- `@app.get("/api/v1/admin/activity") (main.py:7273)`
- `@app.get("/api/v1/admin/wallet-audit") (main.py:7289)`
- `@app.get("/api/v1/admin/announcement") (main.py:7341)`
- `@app.put("/api/v1/admin/announcement") (main.py:7350)`
- `@app.get("/api/v1/admin/balmz/global-supply-reconciliation") (main.py:11450)`

### AI & integrations
- `@app.get("/api/v1/internal/balmz-ai/gemini/status") (main.py:10560)`
- `@app.post("/api/v1/internal/balmz-ai/gemini/chat") (main.py:10571)`
- `@app.post("/api/v1/balmz-ai/ask") (main.py:10808)`
- `@app.get("/api/v1/integrations/gemini/status") (main.py:10955)`
- `@app.post("/api/v1/integrations/gemini/test") (main.py:10966)`

### Utilities & explorer
- `@app.post("/api/v1/contracts/verify") (main.py:8457)`
- `@app.post("/api/v1/explorer/address") (main.py:8507)`
- `@app.get("/api/v1/api-request/key-balance") (main.py:8644)`
- `@app.get("/api/v1/api-keys") (main.py:8674)`
- `@app.post("/api/v1/api-keys") (main.py:8686)`
- `@app.post("/api/v1/api-keys/import") (main.py:8702)`
- `@app.post("/api/v1/api-keys/revoke") (main.py:8725)`
- `@app.post("/api/v1/api-keys/activate") (main.py:8734)`
- `@app.get("/api/v1/coingecko-keys") (main.py:8745)`
- `@app.post("/api/v1/coingecko-keys") (main.py:8755)`
- `@app.post("/api/v1/coingecko-keys/activate") (main.py:8773)`
- `@app.post("/api/v1/coingecko-keys/revoke") (main.py:8786)`
- `@app.post("/api/v1/tools/address-balance") (main.py:8797)`
- `@app.post("/api/v1/contracts/inspect") (main.py:9220)`

## Frontend feature modules identified

- `apps/web/src/ActivityTrace.jsx`
- `apps/web/src/App.jsx`
- `apps/web/src/BalmzAI.jsx`
- `apps/web/src/BalmzBnbMainnetDeployPanel.jsx`
- `apps/web/src/BalmzDeliveryConsole.jsx`
- `apps/web/src/BalmzMainnetMintAdminPanel.jsx`
- `apps/web/src/BrowserPage.jsx`
- `apps/web/src/ContractTools.jsx`
- `apps/web/src/DashboardWalletPanel.jsx`
- `apps/web/src/FeaturePage.jsx`
- `apps/web/src/MainnetReturnCenter.jsx`
- `apps/web/src/OKXWalletInspector.jsx`
- `apps/web/src/ReceiptCenter.jsx`
- `apps/web/src/WalletVault.jsx`
- `apps/web/src/WalletWizard.jsx`

Other important modules include the Neon auth client, navigation, wallet page navigation, network selection, verified-balance handling, wallet safety, wallet signatures, WalletConnect, OKX wallet integration, Solana delivery/mint helpers, and their corresponding regression tests.

## Proposed target module boundaries

Keep the existing HTTP API paths as compatibility adapters while moving implementation into these modules:

1. `services/api/app/main.py`: app construction, middleware, lifespan, health routes.
2. `services/api/app/core/config.py`: validated environment configuration, origin allowlist, chain registry.
3. `services/api/app/domains/identity/`: Neon webhook, password/Google/OTP relays, approved-account gate.
4. `services/api/app/domains/security/`: PIN enrollment, verification, recovery, device and wallet sessions.
5. `services/api/app/domains/users/`: profiles, roles, account status.
6. `services/api/app/domains/wallets/`: wallet profiles, address ownership challenges, wallet activation.
7. `services/api/app/domains/assets/`: token registry, verified balances, pricing, portfolio snapshots.
8. `services/api/app/domains/transactions/`: transfers, withdrawals, deposits, settlement, receipts, idempotency.
9. `services/api/app/domains/blockchain/`: chain adapters, RPC validation, explorer evidence, signing configuration.
10. `services/api/app/domains/balmz/`: token metadata, presale gates, allocation, delivery, mining, reconciliation.
11. `services/api/app/domains/ai/`: provider routing, quotas, usage and entitlements.
12. `services/api/app/domains/admin/`: admin authorization, audit, announcements, operations.
13. `services/api/app/infrastructure/db/`: connection pool, repositories, transaction helpers, versioned migrations.

Do not move code until tests pin down the existing behavior and imports. Extraction should be one domain at a time with route contract tests and no route renaming.

## Data preservation and migration gates

- Identity: Neon user IDs and approved-user relationships remain stable; do not recreate users or force password resets as a migration shortcut.
- Wallets: preserve wallet IDs, address rows, network IDs, ownership verification evidence, and active-wallet selection.
- Balances: do not migrate cached balances as authoritative. Reconcile from chain observations with block number/hash and provider provenance; retain prior audit evidence.
- Transactions: preserve IDs, hashes, idempotency keys, status history, and receipt associations. Never replay a transfer during migration.
- PIN/session security: preserve PIN enrollment and recovery state only through a reviewed compatibility plan; do not log or export PIN hashes or raw tokens.
- Admin: preserve role assignments and admin audit history; authorization must be checked server-side.
- BALMZ: retain existing contract addresses and release gates. Application migration must not trigger chain writes.
- Rollback: keep old and new code compatible with the same schema during staged rollout. Expand schema first; contract only after the old version is retired and rollback window closes.

## First safe extraction candidates

1. Pure frontend helpers already covered by tests: keep them independent and consolidate duplicated API/auth client logic only after behavior comparison.
2. Existing standalone backend modules (`wallet_workflows.py`, `balmz_delivery.py`, `balmz_presale_settlement.py`, `bankconnect.py`, `market_price_cache.py`) should become explicit service boundaries with documented dependencies.
3. Add route contract tests and dependency injection before extracting high-risk auth, session, accounting, or transaction code.
4. Extract a low-risk read-only domain first (health/system metadata or public announcement reads), then identity and wallet reads after test coverage is sufficient.

## Unresolved items requiring staging or database metadata

- Exact production schema/constraints/indexes and data volumes.
- Canonical frontend origin and corresponding CORS preflight behavior.
- Whether the Vercel deployment is intended to be production or preview/secondary.
- Full feature-to-component-to-endpoint mapping for every conditional UI path.
- AI provider/subscription/payment data model and webhook idempotency.
- Render/Vercel active aliases and environment-variable presence by service (names only).
