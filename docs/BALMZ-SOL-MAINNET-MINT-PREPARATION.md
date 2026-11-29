# BALMZ-SOL Mainnet mint preparation

## Scope and safety

This implementation prepares a wallet-signed, unsigned-to-chain transaction payload for the fixed Solana Mainnet BALMZ allocation. It does **not** broadcast, deploy, create a Mainnet account, transfer SOL, revoke authorities, enable presale payments, or store private keys.

The helper is in `apps/web/src/solana-mainnet-mint.js`. It:
- refuses any genesis hash other than the canonical Solana Mainnet-beta genesis hash;
- requires an explicitly supplied mint-authority wallet, distribution-owner address, current rent-exempt lamports, and recent blockhash;
- generates the mint-account keypair in memory only and never returns or transmits its secret key;
- creates one classic SPL Token mint account (82 bytes), initializes it with 9 decimals, creates the distribution owner's associated token account, and mints exactly 10,000,000,000 BALMZ (10^19 base units) using `MintToChecked`;
- uses the connected wallet as fee payer, mint authority, and temporary freeze authority;
- requires both the ephemeral mint-account signature and the connected wallet signature;
- rejects a wallet that changes the reviewed transaction message;
- returns a signed transaction payload and public addresses only, with `broadcasted: false`.

No production address is embedded in this helper. The mint address is generated for the transaction and becomes a production identity only after a finalized Mainnet transaction and independent account verification.

## Required transaction review

Before signing, the owner must verify in the wallet's transaction review:
1. Network is Solana Mainnet-beta (genesis hash `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`).
2. Fee payer and mint/freeze authority are the explicitly approved authority wallet.
3. Distribution owner is the approved BALMZ distribution/treasury wallet.
4. The transaction contains only: create mint account, initialize classic SPL mint, create the distribution ATA, and mint exactly 10B with 9 decimals.
5. Rent and network fee are acceptable.

The signed payload is **not submitted** by this helper. Broadcasting requires a separate explicit owner action and should be implemented only after the release owner approves the exact mint authority, distribution owner, and transaction review.

## Post-deployment verification and authority policy

After a finalized Mainnet signature, use independent read-only RPC and explorer checks to record:
- Mainnet genesis identity and finalized deployment signature/slot;
- mint account address, owner program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`), initialized state and 9 decimals;
- exact supply `10000000000000000000` base units / 10,000,000,000 BALMZ;
- mint authority and freeze authority;
- distribution ATA owner, mint, token program, and exact 10B balance.

Only after these facts are independently verified may a separate, separately reviewed transaction revoke mint and freeze authorities. The mint-preparation helper intentionally does not revoke either authority. Retain finalized signatures for every authority change. Never revoke authorities on the Devnet mint.

## Relationship to the presale

The 1B initial presale tranche is included within the 10B Solana allocation. It must be reserved in the allocation ledger and not minted as additional supply. Settlement records payment allocations; it does not itself deliver tokens. The separate delivery flow must remain gated until the production mint and source token account are independently verified.

## Current deployment evidence

No verified production Solana Mainnet mint or deployment signature is recorded in `docs/BALMZ-RELEASE-READINESS.md`. The Devnet mint `HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF` is test-only. This preparation work does not change the release decision: **NO-GO for public presale, liquidity, or listing** until all evidence and independent review gates pass.
