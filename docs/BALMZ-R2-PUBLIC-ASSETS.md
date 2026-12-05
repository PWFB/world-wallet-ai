# BALMZ public assets — Cloudflare R2 runbook

## Current status

**Not yet published to Cloudflare R2.** The repository contains owner-approved artwork and commit-pinned GitHub URLs, but those are not Cloudflare R2 objects and are not decentralized immutable storage.

The R2 publisher is prepared at `tools/publish-balmz-r2.py`. It uploads only:
- approved BALMZ shield artwork;
- Solana token metadata with the uploaded artwork URL;
- the public BALMZ project metadata document.

It then downloads each public URL and checks the SHA-256 hash before writing a publication manifest. Existing release keys are never overwritten by the script. It does not change contracts, mint tokens, sign transactions, or edit production user data.

## Cloudflare account actions still required

Cloudflare account access is required to create the bucket and public domain. The repository integration cannot create a bucket without Cloudflare credentials.

1. In Cloudflare Dashboard, open **Storage & databases → R2 object storage**.
2. Create a bucket named `balmz-public-assets` (or confirm an existing dedicated BALMZ bucket before changing the name).
3. Keep the bucket private while creating it.
4. Under **Settings → Public access → Custom Domains**, connect a dedicated hostname in a Cloudflare-managed zone, for example `assets.<your-owned-domain>`. Do not guess a domain; use one you control.
5. Wait until the custom domain and TLS status are Active. Do not treat an `r2.dev` URL as production hosting; Cloudflare documents it as a development URL with rate limits and no cache/WAF features.
6. Create an R2 API token with **Object Read & Write** permission restricted to this bucket only. Do not use an account-wide admin token.
7. Store the Access Key ID and Secret Access Key directly in the deployment/CI secret manager. Never commit them or paste them into chat.

Cloudflare's S3 endpoint is `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`; the S3 region is `auto`.

## Upload and verify

Install the optional dependency:

```bash
python -m pip install -r tools/requirements-r2.txt
```

Set these environment variables in a secure shell or CI secret context:

- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME=balmz-public-assets`
- `R2_PUBLIC_BASE_URL=https://assets.<your-owned-domain>`
- `BALMZ_ASSET_RELEASE_ID=<reviewed-git-commit-sha>`

Then run:

```bash
python tools/publish-balmz-r2.py
```

The script:
- uses a content-addressed path for the logo;
- uses release-specific paths for metadata;
- refuses to overwrite an existing release path with different bytes;
- sets a one-year immutable cache header;
- fetches every public object and compares the downloaded SHA-256;
- writes `deployments/balmz-r2-public-assets-<release-id>.json` only after verification.

The versioned paths and no-overwrite behavior protect against accidental changes by this publisher; they are not a claim that the Cloudflare account owner cannot delete or replace objects. Enable bucket versioning and keep a separate protected copy of the release manifest if the account plan and configuration support it.

## Metadata and chain-safety rules

- The Solana metadata URI produced by this process is a public file URI only. It is **not installed on-chain** until a Solana Mainnet mint/metadata transaction is separately prepared, owner-reviewed, signed, finalized, and independently verified.
- The existing Ethereum ERC-20 contract does not receive a metadata URI from this process.
- BNB Chain Mainnet and Solana Mainnet deployment/mint status remain pending as recorded in the asset registry.
- Do not publish an unverified BNB address, Solana Mainnet mint address, market price, listing, liquidity, audit, or launch claim.
- Public asset hosting does not authorize presale, buyer delivery, liquidity creation, listing, or public launch.

## Release acceptance criteria

- Bucket exists in the intended Cloudflare account.
- Dedicated custom domain and TLS are Active.
- R2 token is bucket-scoped and stored only in secret storage.
- Publisher exits successfully.
- Every public object returns HTTP success and the exact expected SHA-256.
- Manifest is reviewed and committed.
- Wallet/explorer visibility and on-chain metadata installation are tracked as separate release gates.
