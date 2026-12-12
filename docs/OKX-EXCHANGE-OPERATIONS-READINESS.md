# OKX exchange operations — scope and release gates

This document separates the **OKX Wallet provider** from the **OKX Exchange REST API**.

## Current application boundary

- The existing OKX Wallet connection reads public EVM/Solana addresses from the OKX wallet provider. It does not authenticate to the user's OKX exchange account.
- The World Wallet Send/Withdraw flow creates an idempotent, reserved transaction request. The connected external wallet must sign and broadcast the chain transaction. The backend verifies a supplied transaction hash and receipt; it does not hold the wallet private key or broadcast the transaction.
- The Swap page remains preview-only. It now supports a read-only Ethereum Mainnet QuoterV2 simulation for the direct BALMZ/WETH pool; it does not construct or submit router transactions.
- The in-app BALMZ DEX quote is separate from OKX Exchange Convert. No OKX Exchange API authentication or Convert trade execution has been enabled.
- No OKX exchange REST authentication headers, API v5 transfer, conversion, order, or withdrawal client were found in this repository audit.

## OKX REST permissions to provision separately

Use the minimum permissions required. Do not put exchange API secrets in browser code, app storage, source control, chat, or ordinary logs.

| Capability | API permission | Endpoint / control |
|---|---|---|
| Read balances and account details | Read | Account/balance read endpoints |
| Funding ↔ trading and supported subaccount movements | Transfer | `POST /api/v5/asset/transfer`; verify final transfer state |
| Obtain Convert pricing | Read | `POST /api/v5/asset/convert/estimate-quote` |
| Execute Convert | Trade | `POST /api/v5/asset/convert/trade`; bind the trade to a fresh quote and its expiry |
| Spot market/limit orders | Trade | `POST /api/v5/trade/order`; validate product, size, price, fee and order state |
| Withdraw from exchange | Withdraw | `POST /api/v5/asset/withdrawal`; funding account, verified destination, explicit approval and full post-submit status verification |

Permission names and endpoint availability can vary by account type and jurisdiction. Confirm the live scope options shown by the user's OKX account before enabling a capability.

## Regional and custody constraints

- Choose the API host documented for the user's OKX legal entity/account region. For a United States OKX account, verify the current U.S. API host and enabled products in that account; do not assume a global OKX host is interchangeable.
- Bind exchange API keys to the service's approved outbound IP addresses when OKX supports it. Do not request a Withdraw-capable key without a documented, stable IP allowlist.
- Configure withdrawal destinations in the OKX address book first. API withdrawals remain subject to OKX account security, identity checks, address allowlists, asset/network availability, and any platform-specific withdrawal restrictions.
- Do not treat a REST response that accepts a request as proof that a transfer or withdrawal completed. Poll the exchange record until its terminal status; reconcile amount, asset, network, destination, fee and transaction hash.
- Use separate API keys for read/transfer/trading versus withdrawal. Keep Withdraw permission disabled until a specific small test withdrawal has been explicitly approved and the destination is verified.

## Required application design before activation

1. Store exchange credentials only in server-side secrets or a dedicated encrypted secret store. Never return secrets or signature material to the browser.
2. Restrict exchange operations to a separately authorized administrator/service role. An exchange API key represents the exchange account, not each World Wallet customer's self-custody wallet.
3. For every write request, require a fresh authenticated session, explicit operation review, idempotency key, allowlisted asset/network/destination, amount bounds, and immutable audit record.
4. Start with read-only account connectivity. Add Transfer and Trade only after independent tests. Keep Withdraw disabled by default.
5. For Convert, request a fresh quote and execute only that quote before its expiry. For spot orders, require explicit order type, price/size limits, and post-order state verification.
6. For withdrawals, require an allowlisted destination and network, a two-step approval, a low-value owner-approved test, and post-withdrawal exchange status plus external chain confirmation. Do not label a pending request as complete.
7. Add mocked endpoint tests, test/demo account tests where supported, failure/replay tests, and a separately approved small live withdrawal test before release.

## Current status

This repository change does **not** enable OKX Exchange API operations. No OKX exchange API credentials or verified withdrawal allowlist were present in the audited Render service environment. The API client, per-user/admin controls, safe confirmation UI, transaction polling and real withdrawal test are still required. Keep OKX exchange Transfer, Convert/Spot Trade and Withdraw buttons disabled until those gates pass.

The existing OKX Wallet external signing path is separate and can continue to be used for owner-approved self-custody transactions once its wallet, network, balance and transaction checks pass.
