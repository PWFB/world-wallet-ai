# World Wallet AI — Complete Rebuild Plan

Status: active rebuild plan
Base: existing `main` application
Policy: preserve live users, balances, wallet records, deployed contracts, and security restrictions.

## Product outcome

Deliver one coherent World Wallet AI product with a responsive web/mobile experience, a stable API, secure identity and session handling, verified wallet data, blockchain integrations, AI services, and a role-protected administration system.

## Non-negotiable safeguards

- Keep public email/password registration disabled. Existing approved accounts may sign in.
- Preserve Neon Auth identity records and existing approved application users.
- Preserve wallet addresses, balances, transaction history, audit records, PIN enrollment, and security sessions; migrate only with verified, reversible procedures.
- Never request, store, log, or transmit wallet seed phrases or private keys.
- Never fabricate balances, token prices, transaction confirmations, or explorer verification.
- Keep Ethereum Mainnet, Sepolia, BNB Chain Mainnet, Solana Mainnet, and Solana Devnet explicitly separated.
- Existing BALMZ Ethereum Mainnet token and vesting contracts are already deployed. Do not redeploy, mint, transfer, or broadcast transactions as part of this application rebuild.
- Keep BALMZ presale, liquidity, listing, and public-launch actions gated until their independent release requirements are satisfied.
- No production deployment, database migration, destructive change, or environment-secret replacement without a reviewed plan and explicit authorization.

## Workstreams and acceptance criteria

### 1. Discovery and baseline
- Inventory frontend routes/components, API routes, database schema/migrations, auth flows, wallet services, AI services, background jobs, integrations, and deployment configuration.
- Record current production service URLs, deployment commits, health checks, and environment-variable *names/presence only*; never export secret values.
- Map each user-facing feature to its backend endpoint and persistence model.
- Establish baseline build, unit, integration, and security test results.

Acceptance: an inspectable feature/service inventory and a known-good rollback point.

### 2. Product design system and frontend
- Establish accessible design tokens, typography, spacing, responsive breakpoints, navigation, reusable components, loading/empty/error states, and mobile-first layouts.
- Rebuild sign-in, PIN verification, dashboard, portfolio, asset detail, send/receive, activity, swap/bridge availability states, AI assistant, announcements, settings, and admin screens.
- Retain the orange `#ff7a18` identity, gold W-shield mark, and “Your Crypto. Your Freedom.” slogan.
- Show unavailable or unsupported capabilities honestly; do not present decorative controls as working features.

Acceptance: route coverage, mobile/desktop visual checks, keyboard/accessibility checks, and component tests.

### 3. Authentication and account security
- Keep Neon as the identity provider unless the audit demonstrates a concrete blocker.
- Correct CORS/origin configuration for the actual production frontend and backend.
- Make approved-account password sign-in, Google sign-in, email verification, PIN enrollment/verification, recovery, refresh, and logout deterministic.
- Enforce server-side authorization and admin role checks; do not rely on hidden frontend controls.
- Add regression tests for closed registration, approved-user access, session expiry, refresh, logout, and unauthorized users.

Acceptance: real browser-to-API end-to-end tests for all supported login paths; no weakening of registration controls.

### 4. Backend and data
- Organize API modules around identity, users, wallets, assets, transactions, pricing, notifications, AI, admin, and BALMZ.
- Define typed request/response contracts, consistent error codes, idempotency, rate limits, audit trails, and health/readiness checks.
- Review database constraints, indexes, transaction boundaries, and migration/rollback procedures.
- Keep secrets server-side and redact credentials and personal data from logs.

Acceptance: API contract tests, database migration tests, permission tests, and rollback validation.

### 5. Wallet and blockchain
- Separate network configuration, RPC providers, address validation, signing requests, transaction submission, and confirmation tracking.
- Keep signing in user-controlled wallets where supported; the server must not custody private keys.
- Verify balances and transaction states against the correct chain and block context.
- Keep testnets visibly labeled and isolated from mainnet assets.
- Preserve current BALMZ token addresses and evidence; never infer verification or supply reconciliation.

Acceptance: chain-specific unit/integration tests and read-only mainnet verification before enabling any write action.

### 6. AI and subscriptions
- Consolidate AI provider routing, usage metering, quotas, subscription entitlements, timeouts, and safe fallbacks.
- Preserve the Free/Pro business rules and existing payment integration only after auditing their live configuration.
- Never expose provider keys in frontend bundles or logs.

Acceptance: quota, billing-webhook, provider-failure, and entitlement tests.

### 7. Administration and operations
- Build role-protected user/account management, audit views, announcement controls, service status, and guarded BALMZ operations.
- Require server-side authorization, confirmation steps, and auditable approvals for sensitive actions.
- Add deployment health checks, structured logs, monitoring, and documented incident/rollback steps.

Acceptance: admin authorization tests, operational runbook, and production smoke tests.

## Delivery sequence

1. Complete inventory and baseline.
2. Agree target architecture and identify high-risk dependencies.
3. Implement shared design system and frontend shell.
4. Stabilize authentication and session handling.
5. Rebuild backend contracts and data layer with reversible migrations.
6. Integrate wallet, blockchain, and AI workstreams.
7. Run full regression, security, and mobile tests.
8. Stage deployment, run smoke tests, then request approval for production rollout.

## Current known architecture

- Monorepo: React/Vite frontend under `apps/web`; FastAPI backend under `services/api`.
- Neon Auth is used for identity; Neon Postgres is used for application persistence.
- Render hosts backend and frontend services; Vercel frontend deployment also exists.
- Wallet integrations include EVM and Solana networks; AI integrations include Gemini and other configured providers.
- Existing authentication timeout/CORS investigation remains an explicit priority.

## First implementation gate

Do not replace the current application shell or change production settings until the route/service/database inventory and baseline tests have been recorded. The first implementation PR must be additive, reviewable, and independently revertible.
