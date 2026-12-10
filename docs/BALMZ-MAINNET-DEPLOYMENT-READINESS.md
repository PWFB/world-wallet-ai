# BALMZ Mainnet Deployment Readiness and Execution Runbook

Last reviewed: 2026-12-03  
Repository: `PWFB/world-wallet-ai`  
Reviewed baseline: `ae19409193007ae0bfdd58c19ee4742a3941e0b8`  
Decision: **ETHEREUM MAINNET DEPLOYMENT RECORDED AND INDEPENDENTLY CORROBORATED; BNB/SOLANA MAINNET PENDING; GLOBAL 31B RECONCILIATION PARTIAL**

This is the single execution checklist for deploying and verifying the planned BALMZ production allocations. It records what exists in GitHub, what can be run without broadcasting, what requires an owner-controlled wallet signature, and what evidence must be saved after each chain deployment.

A GitHub merge or Render application deployment does not deploy a blockchain token. Render deploys the World Wallet AI application only. Token creation requires chain-specific transactions signed by the approved wallet and finalized by the relevant network.

## 1. Target supply — 31,000,000,000 BALMZ

| Chain / allocation | Target | Decimals | Production status |
|---|---:|---:|---|
| Ethereum Mainnet liquid distribution | 10,000,000,000 | 18 | Deployed; independent RPC balance corroboration recorded |
| Ethereum Mainnet immutable reserve vesting | 1,000,000,000 | 18 | Deployed; Routescan/Sourcify verified; Alchemy/PublicNode balance corroboration recorded |
| **Ethereum Mainnet total** | **11,000,000,000** | **18** | **Recorded and independently corroborated at block 26547827** |
| BNB Chain Mainnet | 10,000,000,000 | 18 | Address and receipt not verified |
| Solana Mainnet SPL | 10,000,000,000 | 9 | Production mint and finalized signature not recorded |
| **Global production target** | **31,000,000,000** | — | **Not yet proven on-chain** |

Supply arithmetic: 11B Ethereum + 10B BNB + 10B Solana = 31B. The Ethereum 1B reserve is included in Ethereum's 11B, not added again. The 1B Solana presale tranche is included in Solana's 10B, not additional supply. Sepolia's 1B test deployment, local Hardhat deployments, and the known Solana Devnet mint are excluded.

The 31B value is a cross-chain allocation target. A constant in one EVM contract cannot enforce a global cap across Ethereum, BNB Chain, and Solana. Each chain must be checked independently, then reconciled with exact integer arithmetic. Never call the 31B target the circulating supply or deployed supply until all production records are verified.

## 2. Direct GitHub recovery findings

Reviewed source and records on the repository default branch:

- `contracts/contracts/BalmzToken.sol` — fixed-supply ERC-20 source. Ethereum constructor mints 10B to the deploying EOA and 1B to a separate vesting contract (11B total). BNB constructor mints 10B. Sepolia constructor mints 1B test tokens.
- `contracts/contracts/BalmzReserveVesting.sol` — immutable beneficiary and schedule: 365-day cliff followed by 1,095 days linear vesting. No owner, administrator, revocation, or alternate beneficiary.
- `contracts/scripts/deploy.js` — deployment script supports chain IDs 1, 56, 11155111, and 31337; it checks expected supply and Ethereum vesting state after deployment. On Mainnet it broadcasts a real transaction when run with a configured signer.
- `contracts/scripts/preflight.js` — read-only Ethereum/BNB preflight; it estimates gas and checks native balance but explicitly does not broadcast.
- `apps/web/src/solana-mainnet-mint.js` — prepares and wallet-signs a Solana Mainnet mint transaction for 10B tokens at 9 decimals. It returns `broadcasted: false`; it does not submit the transaction.
- `docs/BALMZ_GLOBAL_SUPPLY_RECONCILIATION_SPEC.md` — read-only cross-chain verification specification. It explicitly requires production addresses and independent RPC observations.
- `assets/balmz/project-metadata.json` — metadata remains a draft; approved logo, canonical website, immutable image URI, and immutable metadata URI are not recorded.

### Other BALMZ repository cross-check

The related repository `Balmasexy/Balmasexy` contains an older, separate `BALMZToken` source with a 1,000,000-token initial supply and owner-controlled mint, pause, and other administrative functions. Its deployment script writes a `deployments/balmz-<network>-<timestamp>.json` file when executed, but the expected deployment JSON files were not present at the checked paths and no committed contract address or transaction hash was found in the repository search. That legacy source is not the current 31B fixed-allocation contract and must not be treated as its deployment proof or reused as the production contract. Related repositories `Balmasexy/world-wallet-balmz`, `Balmasexy/BALMZ-wallet--hub`, and `Balmasexy/wallet-contract` did not return a matching BALMZ contract address, transaction hash, or deployment receipt in the GitHub code search performed for this review.

### Ethereum Mainnet deployment recovery — December 1–3 evidence supersedes the November 29 status

The earlier November 29 note stating that no Ethereum Mainnet token had been deployed is outdated. The current Ethereum deployment registry records a successful BALMZ Mainnet deployment and the December 3 independent RPC evidence update. The exact verified token and reserve vesting addresses, deployment receipt, source verification, and Alchemy/PublicNode corroboration are recorded in `deployments/balmz-ethereum-mainnet.json` and `docs/BALMZ_ETHEREUM_MAINNET_DEPLOYMENT_2026-12-01.md`.

- Token: `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40` (Ethereum chain ID 1, 18 decimals).
- Deployment transaction: `0x3870987a8ad5dbdd4c18ada299ff6f91f11684792e3ada34c1c45fd78467d4e0`; receipt status 1; recorded deployment block 26536127.
- Reserve vesting: `0xF3B2D104138f5087B1CB3cdc56688cD13994E896`; beneficiary/deployer `0xBbDb482aE0895e496676eC84501d2945a404FF2C`.
- Recorded supply: 11B total, comprising 10B liquid deployer balance and 1B reserve balance; 0 reserve released.
- Sourcify exact-match and Routescan source verification are recorded for both contracts. Blockscout verification failed and Etherscan submission was rate-limited; these limitations remain explicit.
- Alchemy independently matched PublicNode at block 26547827 for chain ID, block hash, token/vesting bytecode sizes, total supply, deployer balance, and reserve balance. dRPC corroborated block identity only.

The Ethereum evidence is now recorded and independently corroborated; it is not a security audit and does not establish BNB or Solana deployment. No verified BNB Mainnet contract/receipt or Solana Mainnet mint/finalized signature is recorded. The known Solana address `HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF` is Devnet-only and must never be configured as the production mint.

## 3. Reviewed EVM deployer and contract checks

The EVM source and preflight currently expect this deployer/reserve beneficiary:

`0xbbdb482ae0895e496676ec84501d2945a404ff2c`

The owner previously confirmed this exact address as the current OKX EVM wallet intended for Ethereum and BNB. This recovers the wallet identity, but it does not recover the claimed Ethereum deployment receipt/hash or prove the wallet currently has sufficient native gas. Confirm the address displayed in OKX matches before signing. Do not substitute a different wallet without a reviewed source change and new audit.

### Wallet and receipt recovery result (2026-11-29)

- Recovered OKX EVM deployer: `0xBbDb482aE0895e496676ec84501d2945a404FF2C` (Ethereum chain ID 1 and BNB chain ID 56 intended).
- Ethereum recovery is now resolved by the December 1 deployment manifest and evidence report: token `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40`; transaction `0x3870987a8ad5dbdd4c18ada299ff6f91f11684792e3ada34c1c45fd78467d4e0`; block 26536127; receipt status 1.
- Ethereum supply and bytecode were independently corroborated by PublicNode and Alchemy at block 26547827. Alchemy and PublicNode matched on chain ID, block hash, bytecode sizes, totalSupply, deployer balance, and reserve balance. This is an independent RPC snapshot, not an audit.
- Recovered Solana Mainnet Phantom wallet: `7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN` (owner-confirmed). It is approved as mint authority, transaction fee payer, and native-SOL presale receiving address. It is an ordinary wallet, not the SPL mint account; it must remain separate from the dedicated mint and buyer distribution token account.
- The current `contracts/scripts/deploy.js` signs with a configured local Hardhat private key; the Termux helper is Sepolia-only. Neither can be run by this review because no local signer session or owner signature is available. Do not ask the owner to disclose a private key or seed phrase.

The Ethereum deployment is already recorded; do not deploy a second Ethereum token. The remaining production deployments are BNB Chain Mainnet and Solana Mainnet. Those actions require owner-controlled wallet review/signatures, finalized receipts, and independent RPC checks before either chain is marked deployed.

Ethereum recorded post-deployment state (verified snapshot):
- `name()` = `BALMZ Token`; `symbol()` = `BALMZ`; decimals = 18.
- `totalSupply()` = 11,000,000,000 BALMZ.
- Approved deployer liquid balance = 10,000,000,000 BALMZ.
- Separate immutable vesting contract balance = 1,000,000,000 BALMZ.
- Vesting `token()` equals the token contract; `beneficiary()` equals the approved address; allocation = 1B; released = 0 at deployment.
- Cliff = deployment timestamp + 365 days; vesting end = cliff + 1,095 days.

BNB expected post-deployment state:
- chain ID = 56; decimals = 18; `totalSupply()` = 10,000,000,000 BALMZ.
- Approved deployer balance = 10,000,000,000 BALMZ.
- No Ethereum vesting contract is expected on BNB.

### EVM preflight and deployment commands

Run from the `contracts/` directory on a trusted local machine. Never put private keys in GitHub, source files, issues, chat, or Render frontend variables.

1. Install the exact lockfile dependencies with `npm ci`.
2. Compile and test the exact reviewed commit: `npm run compile` and `npm test`.
3. Set `ETH_RPC_URL`, `BSC_RPC_URL`, and `DEPLOYER_PRIVATE_KEY` only in a local protected environment or approved secret manager.
4. Run `npm run preflight:ethereum` and/or `npm run preflight:bnb`. These commands are read-only. Save their output and confirm the expected chain ID, signer, estimated cost, and sufficient native balance.
5. For Ethereum, first reconcile the earlier reported deployment. Only if no matching valid production contract exists and the owner approves a new deployment, run `npm run deploy:ethereum` from the reviewed release commit.
6. For BNB, after the same source, signer, audit, and wallet review, run `npm run deploy:bnb`.
7. Wait for finalized receipts, then independently read contract state from a second RPC provider and the chain explorer. Do not treat a script's console output alone as independent verification.

The deployment scripts use a locally configured private key; they do not invoke an OKX wallet popup. If the owner prefers wallet-native signing, use the reviewed source/artifacts in a wallet-supported deployment flow and independently compare the resulting deployed bytecode and constructor state. Never export a wallet seed phrase to make this easier.

## 4. Solana Mainnet deployment

Production Solana allocation: exactly 10,000,000,000 BALMZ, 9 decimals, classic SPL Token Program. The current helper validates the Mainnet-beta genesis hash, exact authority wallet, distribution owner, rent-exempt amount, recent blockhash, exact transaction message, and signatures. It generates a separate ephemeral mint keypair in memory, creates and initializes that dedicated mint account, creates the distribution ATA, and mints the exact supply. The Phantom wallet signs as fee payer and mint/freeze authority; it is not itself the mint account. The resulting mint address is generated at preparation time and must be captured from the signed transaction output before submission. The initial mint transaction contains only create-account, InitializeMint, create-associated-token-account, and MintToChecked instructions. It deliberately retains both mint and freeze authority. Do not append SetAuthority(None) to this initial transaction: first finalize the mint, independently verify the exact 10B supply and account state through two RPC sources, then prepare a separate owner-reviewed authority-revocation transaction.

The helper does **not** broadcast. A separate owner-reviewed submission step is required. Before submission, display and confirm in the wallet:
- Solana cluster is Mainnet-beta, not Devnet;
- exact mint-authority/fee-payer public key;
- exact distribution-owner public key;
- exact 10B amount and 9 decimals;
- rent and network fee;
- the transaction message and all instructions.

After submission, record the finalized signature and mint address. Independently verify through two read-only RPC sources:
- Mainnet genesis identity;
- mint account exists and is owned by the expected SPL Token Program;
- initialized mint state and 9 decimals;
- exact raw supply `10000000000000000000` base units;
- distribution ATA mint, owner, and 10B balance;
- mint authority and freeze authority exactly as observed.

The helper currently retains mint and freeze authority. Do not revoke either authority as an automatic follow-up. Authority revocation is a separate irreversible owner-approved transaction after the deployed mint and supply have been independently verified and the final authority policy has been reviewed.

## 5. Required deployment evidence registry

Create one immutable evidence record per chain. A deployment is not complete until all fields are filled from finalized on-chain state.

| Field | Ethereum | BNB Chain | Solana |
|---|---|---|---|
| Network / chain identity | Mainnet / 1 | Mainnet / 56 | Mainnet-beta genesis hash |
| Token / mint address | `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40` | Pending | Pending |
| Separate vesting address | `0xF3B2D104138f5087B1CB3cdc56688cD13994E896` | Not applicable | Not applicable |
| Deployment tx / signature | `0x3870987a8ad5dbdd4c18ada299ff6f91f11684792e3ada34c1c45fd78467d4e0` | Pending | Pending |
| Block number / slot | 26536127 (deployment); 26547827 (independent state snapshot) | Pending | Pending |
| Finality status | Receipt status 1; 2 confirmations observed at record time | Pending | Pending |
| Observed raw supply | 11B × 10^18 | Pending | Pending |
| Decimals | 18 | 18 expected | 9 expected |
| Deployer / mint authority | `0xBbDb482aE0895e496676eC84501d2945a404FF2C` | Pending | Pending |
| Reserve / distribution owner | Vesting contract `0xF3B2D104138f5087B1CB3cdc56688cD13994E896`; beneficiary OKX EOA | Pending | Pending |
| Explorer source / account link | [Routescan token](https://routescan.io/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40?chainid=1); [vesting](https://routescan.io/address/0xF3B2D104138f5087B1CB3cdc56688cD13994E896?chainid=1) | Pending | Pending |
| Independent second-RPC check | Alchemy matched PublicNode at block 26547827; dRPC block-only corroboration | Pending | Pending |

Never put a vesting address, wallet address, token account, Devnet mint, Sepolia contract, or token symbol lookup in the token/mint-address field.

## 6. World Wallet AI and Render integration

The latest Render deploys checked for this review are:
- Frontend: `dep-dc61rhh7lnhs73dnutjg`, status `live`, commit `8e4b0e3d6c6d6d6350101e6367079a161cee95cf`.
- Backend: `dep-dc61on95efls73a6ukf0`, status `live`, same commit.

These are application deployments only. They do not establish that any blockchain contract or mint has been deployed.

After each production asset is independently verified, configure only its verified public address in the backend:
- Ethereum: `WORLD_WALLET_BALMZ_ETH_CONTRACT`
- BNB: `WORLD_WALLET_BALMZ_BNB_CONTRACT`
- Solana: `WORLD_WALLET_BALMZ_SOLANA_MAINNET_MINT`
- Solana treasury: `WORLD_WALLET_BALMZ_PRESALE_RECEIVING_ADDRESS`
- Solana distribution source account and authority: `WORLD_WALLET_BALMZ_SOLANA_DELIVERY_SOURCE_TOKEN_ACCOUNT` and `WORLD_WALLET_BALMZ_SOLANA_DELIVERY_AUTHORITY`

Do not set these to guessed values or Devnet/Sepolia values. Keep private keys and RPC credentials server-side or in a secret manager. Redeploy the backend after reviewed environment changes, then run the read-only supply reconciliation and chain-specific status checks.

Current application CI evidence for the reviewed later baseline was not returned by the combined-status lookup; record CI as **UNVERIFIED**, not PASS, until a successful run for the exact release commit is linked.

## 7. Presale price and release separation

The owner-selected presale reference is **$12 USD per BALMZ-SOL token** for the 1B initial tranche inside the 10B Solana allocation. It is not a market price, valuation, guaranteed return, exchange quote, or liquidity promise. The separate 1 BALMZ-SOL = 1 SOL statement remains a launch target only.

The previously identified stale $7 references in the presale page, backend price constant, setup guide, and payment-intent documentation have been corrected to the owner-approved $12 USD presale reference and covered by a backend readiness regression assertion. This pricing correction does not deploy a token, open payment acceptance, or change the separate 1 BALMZ-SOL = 1 SOL launch target.

## 8. Final go/no-go gates

### Required before irreversible Mainnet deployment
- [x] Recover the Ethereum deployment receipt/hash/address; reuse the recorded verified deployment and do not redeploy.
- [ ] Confirm the approved deployer/beneficiary address in the owner-controlled wallet.
- [ ] Review and audit the exact Solidity source/bytecode and Solana mint instruction plan.
- [ ] Run compile, contract tests, and read-only EVM preflights on the exact release commit.
- [ ] Confirm owner-approved chain order, addresses, authorities, gas/rent funding, and distribution owners.
- [ ] Owner reviews and signs each exact Mainnet transaction in the correct wallet/network.
- [ ] Save finalized transaction receipts/signatures and independent explorer/RPC evidence.

### Required before presale, listing, liquidity, or public launch
- [ ] All three production chain allocations independently verified and reconciled to exactly 31B.
- [ ] Treasury ownership proven by a harmless signed-message challenge bound to the exact configured treasury address.
- [ ] Solana mint/freeze authority state reviewed and any separately approved authority changes finalized.
- [ ] Approved logo, immutable metadata/image URIs, canonical website, and public disclosures published.
- [ ] Independent third-party security audit and remediation evidence published.
- [ ] Delivery, refund, reconciliation, replay-protection, and operational incident tests completed.
- [ ] All price displays and buyer disclosures consistently show the owner-approved $12 USD reference.
- [ ] Explicit owner release approval recorded; all presale flags remain closed until then.

## 9. Current decision and exact next action

**Current status: Ethereum's 11B production allocation is deployed and independently corroborated at the recorded snapshot; BNB Mainnet and Solana Mainnet evidence remain absent; the full 31B allocation is therefore only partially deployed and not reconciled.**

Do not initiate another Ethereum deployment. The next actions are to complete the BNB Chain source/preflight review and owner-controlled deployment, then prepare and owner-sign the Solana Mainnet mint transaction. After each transaction, record the finalized receipt/signature and independent two-provider supply, authority, and wallet-account evidence. Keep presale and public launch closed until all three chains reconcile exactly to 31B and every release gate passes.

Never send a private key, seed phrase, wallet PIN, or OTP to ChatGPT or commit it to GitHub. A public address and a transaction hash are sufficient for independent read-only verification.


## 10. Owner-confirmed Solana authority wallet (2026-11-29)

The owner confirmed that `7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN` is their Phantom wallet and approved using it as the BALMZ-SOL Mainnet mint authority and transaction signer while keeping the wallet address unchanged. The Explorer details supplied by the owner show 0.25 SOL, zero allocated data, and System Program ownership; the shown transaction contains only Advance Nonce and Transfer instructions. Those facts are consistent with an ordinary funded wallet, not an initialized SPL mint.

Deployment decision: preserve this Phantom address as the fee payer, mint authority, and (currently) freeze authority in the existing helper. Use a separate dedicated mint keypair generated in memory for the SPL mint account. Do not attempt to initialize the Phantom wallet address as the mint. The helper returns the generated mintAddress; record and verify that exact address after signing and before any submission. The existing Devnet mint `HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF` remains Devnet-only and is not automatically reused on Mainnet.

The owner approved this architecture, not a Mainnet broadcast. Mainnet submission still requires explicit review of the generated mint address, distribution owner, amount, rent, fees, and wallet instructions, followed by the owner's Phantom signature and independent finalized-state verification. No private key or recovery phrase is requested or handled.


## 11. Owner-approved Phantom presale receiving wallet (2026-11-29)

The owner accepted the recommendation to use `7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN` as the native-SOL presale treasury address as well as the mint-authority/fee-payer wallet. Native SOL proceeds are intended to be visible in this Phantom wallet. BALMZ buyer inventory remains in a separate SPL distribution token account; the production mint is another separate account.

The current presale payment verifier is for native SOL transfers. USDC must remain unsupported/disabled until a separate SPL-token payment verifier, treasury token-account checks, settlement tests, and explicit release approval are implemented. If USDC is later enabled, it will appear in Phantom as a separate token balance, not in the SOL balance.

The backend receiving-address environment variable may be set to the exact Phantom address only after a fresh, administrator-bound message-signature proof of control and independent Mainnet readiness checks. The address selection does not itself prove treasury control, enable payment acceptance, deploy a mint, move funds, or authorize token delivery. Keep all presale release flags closed.


## 12. Solana SIMD feature-gate tracking (2026-11-29)

The following protocol proposals are tracked as runtime compatibility observations, not as reasons to alter the standard SPL Token mint design:

| SIMD | Change tracked | Reported Devnet epoch | Reported Testnet epoch | BALMZ-SOL treatment |
|---|---|---:|---:|---|
| SIMD-0512 | SHA-512 syscall | 1092 | 977 | Check only if a custom on-chain program depends on this syscall; no change to classic SPL Token mint instructions. |
| SIMD-0449 | Direct account pointers in program input | 1099 | 981 | Runtime/program compatibility observation; no change to the canonical SPL Token or ATA program IDs. |
| SIMD-0317 | Enforce 32 data + 32 coding shreds per FEC set | 1217 | 1092 | Validator networking change; no direct token-mint or supply impact. |
| SIMD-0599 | Remove inactive stakes from stake delegations | 1218 | 1081 | Stake-reward accounting change; no direct token-mint or supply impact. |

Proposal references:
- https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0512-sha512-syscall.md
- https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0449-direct-account-pointers-in-program-input.md
- https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0317-enforce-32-data-shreds.md
- SIMD-0599 feature-gate account: https://explorer.solana.com/address/RMsTKfD6hZnBhhNvgGBeKNrqCNkeoP3DYYxNtcuWtRg/feature-gate?cluster=mainnet-beta

Pre-deployment checks:
- [x] Confirm source constants use the classic SPL Token Program ID `TokenkegQfeZyiNwAJvNbGKPFXCWuBvf9Ss623VQ5DA`.
- [x] Confirm source constants use the Associated Token Account Program ID `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL`.
- [x] Confirm the existing mint helper builds the standard create-mint, InitializeMint, create-ATA, and MintToChecked instruction sequence.
- [ ] Query current Mainnet-beta feature-gate activation state for all four proposals at deployment time; Devnet/Testnet epochs do not prove Mainnet activation.
- [ ] Run the complete Solana delivery test command and record a successful CI run for the exact release commit.
- [ ] Run a fresh Mainnet RPC preflight for genesis hash, 82-byte mint rent exemption, recent blockhash, fee estimate, and Phantom balance.
- [ ] Obtain explicit Phantom review/signature for the exact generated transaction; then independently verify finalized mint and supply through two RPC sources.

The existing source uses `@solana/web3.js` 1.98.4 and the classic SPL Token / ATA program IDs above. Do not change token program IDs, migrate token programs, or rewrite the mint instruction sequence solely because of these SIMDs. Mainnet activation status, live rent, and live blockhash must be checked from Mainnet RPC immediately before transaction preparation.

All production mint and presale release gates remain CLOSED until the Mainnet transaction is finalized and the mint address, 9 decimals, exact raw supply, distribution ATA balance, and authority state are independently verified. This SIMD tracking section does not authorize broadcasting, treasury activation, payment acceptance, or token delivery.
