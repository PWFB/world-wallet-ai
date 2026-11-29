# BALMZ Release Readiness

Last reviewed: 2026-11-29  
Repository baseline: `main` at `8e4b0e3d6c6d6d6350101e6367079a161cee95cf`  
Status: **PRE-LAUNCH — DO NOT ANNOUNCE AS LIVE OR LISTED**

This is the release-control record for BALMZ. It distinguishes checked-in source and approved allocation policy from actions that require a wallet signature, real assets, external verification, or an independent auditor.


## 0. Current release evidence (2026-11-29)

This section supersedes any older repository-baseline timestamp above. It records the current source and deployment evidence; it does not change the NO-GO release decision.

| Check | Current evidence | Result |
|---|---|---|
| World Wallet AI application CI | No workflow run or combined-status evidence was returned for the later commits `5764eb1` / `8e4b0e3` during this review. Earlier CI evidence on `34e8b2e` does not validate these later commits. | UNVERIFIED for current baseline |
| Render frontend | Live deployment on exact commit `8e4b0e3d6c6d6d6350101e6367079a161cee95cf` (Render deploy `dep-dc61gm2jnfac73etfu40`). | PASS |
| Render backend | Live deployment on exact commit `8e4b0e3d6c6d6d6350101e6367079a161cee95cf` (Render deploy `dep-dc61i96c6qcc73apsr7g`). | PASS |
| EVM production deployments | No verified Ethereum or BNB Mainnet contract addresses, deployment receipts, or explorer source links recorded. | BLOCKED |
| Solana production mint | No verified Solana Mainnet mint recorded. The known `HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF` address is Devnet-only. | BLOCKED |
| Treasury ownership | Mainnet treasury ownership proof and current configured receiver are not independently evidenced in this release register. | BLOCKED |
| Presale payment and delivery | Release flags must remain false until mint, treasury, payment, delivery, security, and owner approvals are evidenced. | CLOSED |
| Independent audit / public launch evidence | No third-party audit report, canonical public token metadata/website evidence, or funded liquidity record is attached here. | BLOCKED |

### Immediate no-deploy controls

- Do not deploy another token or mint until the project owner has identified whether an existing production BALMZ asset exists and approved the exact chain/address plan. The Devnet mint is never a production substitute.
- Do not use a public wallet balance as proof of treasury control. Complete the exact-address signed challenge from the wallet that controls the configured treasury.
- Do not enable presale flags, publish payment instructions, create liquidity pools, or revoke token authorities based only on application CI or Render deployment success.
- Set the owner-selected BALMZ-SOL presale reference price to **$12 USD per BALMZ token**. This is a proposed presale offer price only; it is not an observed market price, guaranteed value, exchange quote, or evidence of liquidity.
- Keep the $12 USD presale reference price distinct from the 1 BALMZ-SOL = 1 SOL launch target; neither establishes a guaranteed market price or liquidity.


## 0.1 Verified implementation update (2026-11-29)

- PR #444 merged the Solana Mainnet mint-preparation helper. It accepts only the canonical Mainnet-beta genesis hash, requires the configured authority wallet to sign the exact reviewed transaction, and returns a signed transaction payload with `broadcasted: false`. It does not send the transaction or return the ephemeral mint secret key.
- PR #445 merged a stronger Solana delivery regression assertion: the signed transaction message must match the prepared message byte-for-byte and all required signatures must verify cryptographically.
- Earlier main World Wallet AI CI evidence passed on merge commit `34e8b2ec72e8371868ebab3f1dadcdee3d7291d3` (web build and API regression suite); it is historical and does not establish CI status for the current baseline.
- Current Render frontend and backend are both Live on `8e4b0e3d6c6d6d6350101e6367079a161cee95cf`. Frontend deploy: `dep-dc61gm2jnfac73etfu40`; backend deploy: `dep-dc61i96c6qcc73apsr7g`.
- The Solana mint helper is preparation only. It is not evidence of a deployed mint, funded token account, treasury ownership, or successful delivery.
- Existing delivery implementation builds and validates wallet-signed SPL `TransferChecked` transactions and has tests. The refund runbook is explicitly manual: no automatic refund transaction service is implemented. Database allocation/settlement is not on-chain token delivery.
- The production token metadata JSON remains a draft: logo approval, canonical website, immutable metadata URI, and immutable image URI are null/unset in `assets/balmz/project-metadata.json`.

## 0.2 Required external evidence still outstanding

1. Owner-supplied and independently verified Ethereum Mainnet token + reserve vesting contract addresses, deployment receipts, chain IDs, source verification URLs, and reserve beneficiary proof.
2. Owner-supplied and independently verified BNB Chain Mainnet token address, deployment receipt, chain ID, and source verification URL.
3. Explicitly approved Solana Mainnet mint-authority and distribution-owner addresses; a finalized mint transaction; independent RPC/explorer verification of mint, 9 decimals, exact 10B supply, token account, and authorities.
4. Exact configured treasury address signed by its controlling wallet using the existing challenge/verify workflow; record the verification proof and do not set the release flag by hand.
5. Independent qualified contract audit with report, exact source commit/address scope, findings, and remediation evidence. Internal CI is not an independent audit.
6. Owner-approved logo and metadata, published to an immutable public URI and verified by fetching the JSON/image without authentication; canonical public website and disclosures.
7. Full delivery/refund/reconciliation operational test evidence. Refund remains a manual, two-person-approved outbound SOL process; do not describe it as automated.

The repository currently does not contain enough verified public production address evidence to identify the authorized Ethereum, BNB, or Solana assets. Do not infer addresses from connected user wallets, Devnet, token symbol/name matches, or undocumented environment values.

## Executive status

| Workstream | Current evidence | Status |
|---|---|---|
| 1. Token contracts | EVM Solidity token and immutable reserve vesting sources exist. No verified Ethereum or BNB production deployment manifest/receipt is recorded. Solana Mainnet mint transaction preparation is implemented and tested; no production mint deployment proof exists. | **PARTIAL** |
| 2. Supply and mint policy | The source defines a 31,000,000,000 BALMZ global allocation target. EVM supply is fixed per allowed chain. Solana has a tested Mainnet-only 10B / 9-decimal wallet-signing preparation path; production mint creation, finalized supply verification, and final authority settings remain pending. | **POLICY DEFINED; IMPLEMENTATION PARTIAL** |
| 3. Explorer verification | No Ethereum, BNB Chain, or Solana Mainnet contract/mint address plus verified explorer evidence is recorded in the checked-in release registry. | **PENDING** |
| 4. Logo and metadata | Name, symbol, and intended decimals are specified in source/docs. An approved production logo, immutable image URL, canonical token metadata URI, and published metadata record are not evidenced. | **PARTIAL** |
| 5. Website and documentation | Token documentation and release notes are now written in this branch. A dedicated public BALMZ website, canonical domain, and ownership/contact evidence are not yet recorded. | **DOCUMENTATION WRITTEN; WEBSITE PENDING** |
| 6. Liquidity and trading | No verified pool address, pool reserves, LP ownership/lock evidence, or market is recorded. A target quote is not a guaranteed price. | **PENDING — NO LIQUIDITY CLAIM** |
| 7. Security | Solidity tests and a contract-check workflow exist. No independent third-party audit report or completed Mainnet security sign-off is recorded. | **PARTIAL — AUDIT REQUIRED** |

## 1. Contract readiness

### EVM contracts present

- `contracts/contracts/BalmzToken.sol`
- `contracts/contracts/BalmzReserveVesting.sol`
- Solidity compiler target: 0.8.24
- OpenZeppelin Contracts: 5.6.1, pinned in the contract package manifest/lockfile
- EVM deployment is restricted to chain IDs 1 (Ethereum), 56 (BNB Chain), 11155111 (Sepolia testnet), and 31337 (local Hardhat). Unsupported chain IDs revert.
- Ethereum and BNB Mainnet deployment require the configured fixed reserve recipient address. This must be reviewed in the wallet UI before any deployment signature.

### Missing/unchecked items

- No verified Ethereum or BNB Mainnet deployment addresses/receipts/source-verification URLs are recorded in this repository.
- A Mainnet-only Solana mint preparation helper is present at `apps/web/src/solana-mainnet-mint.js`, with regression tests at `apps/web/src/solana-mainnet-mint.test.js`. It builds (but does not broadcast) the mint-account creation, initialize-mint, associated-token-account creation, and exact 10B `MintToChecked` instructions. The known Devnet mint is test-only and must not be reused on Mainnet.
- A source file is not proof that a contract was deployed, verified, audited, or that its supply is circulating.

**Release gate:** do not announce a chain as live until its exact chain ID, address, deployment transaction, observed decimals/supply, authority state, and explorer source/metadata verification have been recorded.

## 2. Presale price policy

- Owner-selected presale reference price: **$12 USD per BALMZ-SOL token**.
- Scope: the Solana Mainnet presale tranche only; the 1,000,000,000-token tranche remains part of the existing 10,000,000,000 Solana allocation, not additional supply.
- This is a stated presale offer/reference price, not a live market price, guaranteed exchange rate, valuation, return, or promise of liquidity. No public market price is established until a real, independently verifiable market exists.
- The price must be displayed with USD denomination and clear network/token identity. Do not silently convert it to SOL or NGN using a stale rate; show a separately sourced, timestamped conversion only if that feature is later approved.
- Do not accept payments or enable presale flags from this documentation change. Payment acceptance remains closed pending production mint and treasury verification, delivery/refund/reconciliation tests, independent audit, published metadata, and explicit owner release approval.
- This price does not alter contract code, token supply, vesting, mint authority, or the 1 BALMZ-SOL = 1 SOL launch target.

## 3. Approved production supply policy

| Allocation | Production allocation |
|---|---:|
| Ethereum Mainnet liquid distribution | 10,000,000,000 BALMZ |
| Ethereum reserve vesting | 1,000,000,000 BALMZ |
| BNB Chain Mainnet distribution | 10,000,000,000 BALMZ |
| Solana Mainnet allocation | 10,000,000,000 BALMZ |
| **Global target / maximum allocation** | **31,000,000,000 BALMZ** |

Decimals:
- Ethereum and BNB Chain ERC-20: 18
- Solana Mainnet SPL: 9 (must be implemented and verified before production release)

The Ethereum reserve is already included in the 31B total; it is not extra supply. The 1B initial Solana presale tranche described in the presale runbook is part of the 10B Solana allocation, not additional supply. Sepolia's 1B test deployment and local Hardhat test deployments are excluded from production totals.

The EVM contracts have no public mint, owner, pause, proxy, or upgrade entry point. The Solana mint-preparation helper retains mint and freeze authority for the signing wallet; it does not broadcast or revoke either authority. After an actual production mint, independently verify the exact 10B supply, mint owner/program, decimals, distribution account and authority state. Any authority revocation is a separate owner-approved transaction after independent verification.

## 4. Explorer verification record

Record one row per production chain after deployment:

| Network | Chain ID / cluster | Token / mint address | Deployment signature | Observed supply | Decimals | Authority state | Explorer source/metadata link |
|---|---|---|---|---:|---:|---|---|
| Ethereum Mainnet | 1 | Not recorded | Not recorded | Not verified | 18 planned | Fixed-supply contract source; on-chain state pending | Pending |
| BNB Chain Mainnet | 56 | Not recorded | Not recorded | Not verified | 18 planned | Fixed-supply contract source; on-chain state pending | Pending |
| Solana Mainnet | Mainnet-beta | Not recorded | Not recorded | Not verified | 9 planned | Pending implementation/verification | Pending |

Do not substitute a Devnet mint, Sepolia contract, personal wallet, token account, or reserve/vesting address for a production token contract address.

## 5. Metadata publication checklist

Canonical token identity:
- Name: **BALMZ Token**
- Symbol: **BALMZ**
- EVM decimals: **18**
- Solana Mainnet decimals: **9**
- Description: **BALMZ is a fixed-supply, multi-chain digital token with separately accounted Ethereum, BNB Chain, and Solana allocations.**
- Market price: **Not established**
- Guaranteed return / APY: **None**
- Official website, logo image URL, and canonical metadata URI: **Not yet evidenced; must be supplied and published before wallet/listing submissions.**

Publish the same approved name/symbol/description and approved artwork everywhere. Keep chain-specific contract/mint addresses distinct. Never use a testnet mint in production metadata. After publication, fetch the hosted JSON and image back from a clean, unauthenticated session and record the content URL and content hash.

## 6. Website and documentation

The token documentation is being completed in `Package-04-BALMZ-Token/docs/04-BALMZ/`. A dedicated public project website still needs a canonical domain, project-controlled hosting, privacy/contact disclosures, risk statement, contract registry, and a public link to the security report. Do not treat the World Wallet AI application as a substitute for a dedicated token information page unless the project explicitly adopts that role.

Required public content before listing applications:
- project description and real utility (only functionality that exists);
- chain-by-chain contract registry;
- supply and vesting schedule;
- governance status (including the fact that no DAO/voting contract is presently documented);
- risk and volatility disclosure, no guaranteed returns;
- security review/audit report and contact channel;
- privacy policy and terms appropriate to the actual product and jurisdictions.

## 7. Liquidity and trading controls

No liquidity is established by this repository review. Before a public trading announcement, record:
- DEX and exact pool address on each supported chain;
- pool token pair and initial amounts funded;
- transaction hashes and observed reserves after finality;
- LP token/NFT owner and whether the position is locked, timelocked, or retained;
- any market-maker or treasury authority and the conflict-of-interest disclosure;
- a monitoring and incident response process.

Do not advertise a price, depth, exchange listing, or liquidity lock without independently checkable evidence. The previously documented target of 1 BALMZ-SOL = 1 SOL is a target only; it is not a guaranteed market price and needs a disclosed mechanism and sufficient funded liquidity. Do not create a pool, approve a router, or transfer treasury assets without explicit owner review and approval.

## 8. Security and launch sign-off

The existing Solidity unit tests and GitHub Actions contract workflow are useful automated checks, not an independent audit. Before launch:
- run `npm ci`, `npm run compile`, and `npm test` from `contracts/` on the exact release commit;
- retain the complete CI run link and compiler output;
- independently review constructor chain guards, fixed allocations, vesting math, and the absence of privileged mint/upgrade controls;
- verify deployment signer, chain ID, constructor outcome, supply and vesting recipient using a second read-only RPC/explorer;
- perform adversarial review for malicious tokens, replay/duplicate payments, wrong-chain payments, under/overpayment, failed settlement, decimals confusion, and UI price fabrication;
- complete an independent audit by a named, qualified third party and publish its scope, commit hash, report, and remediation status;
- perform a final owner-controlled wallet review before any Mainnet transaction.

Do not label the token "audited" until a report for the exact deployed source/commit exists and all critical/high findings are resolved or transparently disclosed.

## Release decision

**Current decision: NO-GO for public launch, liquidity opening, presale payment acceptance, or listing submission.**

This no-go is not a statement that the source code is unusable; it reflects missing production Ethereum/BNB/Solana deployment proofs, treasury ownership proof, published/approved metadata and canonical website evidence, funded-liquidity evidence, and independent audit sign-off.

The release owner can move a gate to PASS only by adding reproducible evidence to this file and the chain registry. Never replace missing evidence with an estimate, screenshot of an unverified wallet, an off-chain balance, or a promotional claim.
