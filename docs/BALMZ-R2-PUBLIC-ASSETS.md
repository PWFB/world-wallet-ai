# BALMZ public assets — Cloudflare R2 runbook

## Current status

Cloudflare R2 publication is **not yet complete**. The repository contains owner-approved BALMZ artwork and commit-pinned GitHub URLs, but these are not R2 objects and are not decentralized immutable storage.

## Cloudflare account setup

1. In Cloudflare Dashboard, open **Storage & databases → R2 object storage**.
2. Create a dedicated bucket named `balmz-public-assets` (first confirm that no existing production bucket should be reused).
3. Keep it private while creating it.
4. Under **Settings → Public access → Custom Domains**, connect a dedicated hostname in a Cloudflare-managed zone, such as `assets.<your-owned-domain>`. Do not use a domain you do not control.
5. Wait until the custom domain and TLS status are Active.
6. Create an R2 API token with **Object Read & Write**, scoped to this bucket only.
7. Store the S3 Access Key ID and Secret Access Key in deployment/CI secret storage. Never commit or paste them into chat.

Cloudflare documents the S3 endpoint as `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` and the region as `auto`. Public buckets are private by default. For production, use a custom domain; Cloudflare documents `r2.dev` as a development URL with rate limits and without cache/WAF features.

## Publisher configuration

The R2 publisher uses these environment variables:

- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME=balmz-public-assets`
- `R2_PUBLIC_BASE_URL=https://assets.<your-owned-domain>`
- `BALMZ_ASSET_RELEASE_ID=<reviewed-git-commit-sha>`

Install the optional dependency with `python -m pip install -r tools/requirements-r2.txt`, then run `python tools/publish-balmz-r2.py`.

The publisher uploads only the approved logo and metadata files, uses content-addressed/release-specific keys, refuses to overwrite an existing release key with different content, applies immutable cache headers, fetches every public object, verifies SHA-256, and writes a release manifest. It does not access wallets, sign transactions, or write to any chain.

## Metadata and chain-safety rules

- A published Solana metadata URI is a public file URI only. It is **not installed on-chain** until a separate Solana Mainnet metadata transaction is owner-reviewed, signed, finalized, and independently verified.
- This process does not add metadata to the existing Ethereum ERC-20 contract.
- BNB Chain Mainnet and Solana Mainnet deployment/mint remain pending as recorded in the asset registry.
- Do not publish unverified contract/mint addresses, prices, listings, liquidity, audit, or launch claims.
- R2 publication does not authorize presale, buyer delivery, liquidity creation, listing, or public launch.

## Acceptance criteria

- Bucket exists in the intended Cloudflare account.
- Dedicated custom domain and TLS are Active.
- R2 credentials are bucket-scoped and held only in secret storage.
- Publisher completes successfully.
- Every public object returns HTTP success and the expected SHA-256.
- Publication manifest is reviewed and committed.
- On-chain metadata installation and wallet visibility remain separate release gates.
