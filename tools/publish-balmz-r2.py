#!/usr/bin/env python3
"""Publish approved BALMZ public artwork and metadata to Cloudflare R2.

This tool uploads only static public assets. It never touches a wallet, chain,
token contract, user data, or application secrets. Existing release keys are
never overwritten: a repeat run succeeds only when the stored SHA-256 matches.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = ROOT / "assets" / "balmz"


def required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise SystemExit(f"Missing required environment variable: {name}")
    return value


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def public_url(base: str, key: str) -> str:
    return f"{base.rstrip('/')}/{key}"


def verify_public_url(url: str, expected_hash: str) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": "BALMZ-Asset-Publisher/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            actual = sha256(response.read())
    except (urllib.error.URLError, TimeoutError) as exc:
        raise SystemExit(f"Public URL verification failed for {url}: {exc}") from exc
    if actual != expected_hash:
        raise SystemExit(f"Public URL content hash mismatch for {url}")


def main() -> None:
    try:
        import boto3
        from botocore.exceptions import ClientError
    except ImportError as exc:
        raise SystemExit("Install the optional publisher dependency: pip install -r tools/requirements-r2.txt") from exc

    account_id = required("CLOUDFLARE_ACCOUNT_ID")
    access_key = required("R2_ACCESS_KEY_ID")
    secret_key = required("R2_SECRET_ACCESS_KEY")
    bucket = required("R2_BUCKET_NAME")
    base_url = required("R2_PUBLIC_BASE_URL").rstrip("/")
    release_id = os.getenv("BALMZ_ASSET_RELEASE_ID", "").strip()
    if not release_id:
        release_id = os.getenv("GITHUB_SHA", "").strip()
    if not release_id:
        raise SystemExit("Set BALMZ_ASSET_RELEASE_ID to a stable release identifier (for example the reviewed Git commit SHA).")
    if not re.fullmatch(r"[A-Za-z0-9._-]{7,80}", release_id):
        raise SystemExit("BALMZ_ASSET_RELEASE_ID must be 7-80 safe characters.")
    parsed = urlparse(base_url)
    if parsed.scheme != "https" or not parsed.netloc or parsed.query or parsed.fragment:
        raise SystemExit("R2_PUBLIC_BASE_URL must be a public HTTPS base URL without query or fragment.")

    s3 = boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
    )

    logo = (ASSET_DIR / "balmz-logo.svg").read_bytes()
    logo_hash = sha256(logo)
    logo_key = f"images/balmz-logo.{logo_hash}.svg"
    logo_url = public_url(base_url, logo_key)

    solana = json.loads((ASSET_DIR / "solana-token-metadata.json").read_text())
    solana["image"] = logo_url
    for item in solana.get("properties", {}).get("files", []):
        if item.get("type", "").startswith("image/"):
            item["uri"] = logo_url
    solana_bytes = (json.dumps(solana, ensure_ascii=False, indent=2) + "\n").encode()
    solana_hash = sha256(solana_bytes)
    solana_key = f"metadata/solana-token-metadata.{release_id}.json"
    solana_url = public_url(base_url, solana_key)

    project = json.loads((ASSET_DIR / "project-metadata.json").read_text())
    artwork = project.setdefault("artwork", {})
    artwork["canonicalImageUri"] = logo_url
    publication = project.setdefault("publication", {})
    publication["immutableImageUri"] = logo_url
    publication["immutableMetadataUri"] = public_url(base_url, f"metadata/project-metadata.{release_id}.json")
    publication["status"] = "r2_versioned_public_assets_published"
    publication["solanaTokenMetadataUri"] = solana_url
    project["image"] = logo_url
    solana_mainnet = project.setdefault("productionContracts", {}).setdefault("solanaMainnet", {})
    solana_mainnet["tokenMetadataUri"] = solana_url
    project_bytes = (json.dumps(project, ensure_ascii=False, indent=2) + "\n").encode()
    project_hash = sha256(project_bytes)
    project_key = f"metadata/project-metadata.{release_id}.json"

    uploads = [
        (logo_key, logo, "image/svg+xml", logo_hash),
        (solana_key, solana_bytes, "application/json", solana_hash),
        (project_key, project_bytes, "application/json", project_hash),
    ]

    for key, body, content_type, digest in uploads:
        try:
            existing = s3.head_object(Bucket=bucket, Key=key)
            existing_hash = (existing.get("Metadata") or {}).get("sha256", "")
            if existing_hash != digest:
                raise SystemExit(
                    f"Refusing to overwrite existing object {key}: stored SHA-256 differs. "
                    "Choose a new BALMZ_ASSET_RELEASE_ID."
                )
            print(f"UNCHANGED {key} sha256={digest}")
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            status = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code not in {"404", "NoSuchKey", "NotFound"} and status != 404:
                raise
            s3.put_object(
                Bucket=bucket,
                Key=key,
                Body=body,
                ContentType=content_type,
                CacheControl="public, max-age=31536000, immutable",
                Metadata={"sha256": digest, "release-id": release_id},
            )
            print(f"UPLOADED {key} sha256={digest}")

    manifest = {
        "releaseId": release_id,
        "bucket": bucket,
        "objects": [
            {"key": key, "url": public_url(base_url, key), "sha256": digest, "contentType": ctype}
            for key, _, ctype, digest in uploads
        ],
        "metadataUri": public_url(base_url, project_key),
        "imageUri": logo_url,
        "solanaTokenMetadataUri": solana_url,
    }
    for item in manifest["objects"]:
        verify_public_url(item["url"], item["sha256"])
        print(f"VERIFIED {item['url']} sha256={item['sha256']}")

    output = ROOT / "deployments" / f"balmz-r2-public-assets-{release_id}.json"
    output.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Manifest written: {output.relative_to(ROOT)}")
    print("Publication completed for public assets only. No on-chain metadata was changed.")


if __name__ == "__main__":
    main()
