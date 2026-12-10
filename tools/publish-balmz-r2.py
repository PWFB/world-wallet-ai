#!/usr/bin/env python3
"""Publish BALMZ public assets to Cloudflare R2 and verify public bytes."""
from __future__ import annotations
import hashlib, json, os, re, sys, urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "balmz"

def need(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise SystemExit(f"Missing environment variable: {name}")
    return value

def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def url(base: str, key: str) -> str:
    return base.rstrip("/") + "/" + key

def verify(uri: str, expected: str) -> None:
    req = urllib.request.Request(uri, headers={"User-Agent": "BALMZ-R2-Publisher/1.0"})
    with urllib.request.urlopen(req, timeout=30) as response:
        actual = digest(response.read())
    if actual != expected:
        raise SystemExit(f"SHA-256 mismatch for public object: {uri}")

def main() -> None:
    try:
        import boto3
        from botocore.exceptions import ClientError
    except ImportError:
        raise SystemExit("Install optional dependency: python -m pip install -r tools/requirements-r2.txt")

    account = need("CLOUDFLARE_ACCOUNT_ID")
    bucket = need("R2_BUCKET_NAME")
    base = need("R2_PUBLIC_BASE_URL").rstrip("/")
    release = need("BALMZ_ASSET_RELEASE_ID")
    parsed = urlparse(base)
    if parsed.scheme != "https" or not parsed.netloc or parsed.query or parsed.fragment:
        raise SystemExit("R2_PUBLIC_BASE_URL must be an HTTPS custom-domain base URL.")
    if not re.fullmatch(r"[A-Za-z0-9._-]{7,80}", release):
        raise SystemExit("BALMZ_ASSET_RELEASE_ID must be 7-80 safe characters.")

    s3 = boto3.client(
        "s3",
        endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
        aws_access_key_id=need("R2_ACCESS_KEY_ID"),
        aws_secret_access_key=need("R2_SECRET_ACCESS_KEY"),
        region_name="auto",
    )

    logo = (ASSETS / "balmz-logo.svg").read_bytes()
    logo_hash = digest(logo)
    logo_key = f"images/balmz-logo.{logo_hash}.svg"
    logo_url = url(base, logo_key)

    solana = json.loads((ASSETS / "solana-token-metadata.json").read_text())
    solana["image"] = logo_url
    for file in solana.get("properties", {}).get("files", []):
        if file.get("type", "").startswith("image/"):
            file["uri"] = logo_url
    solana_bytes = (json.dumps(solana, indent=2, ensure_ascii=False) + "\n").encode()
    solana_hash = digest(solana_bytes)
    solana_key = f"metadata/solana-token-metadata.{release}.json"
    solana_url = url(base, solana_key)

    project = json.loads((ASSETS / "project-metadata.json").read_text())
    project.setdefault("artwork", {})["canonicalImageUri"] = logo_url
    publication = project.setdefault("publication", {})
    publication["immutableImageUri"] = logo_url
    publication["immutableMetadataUri"] = url(base, f"metadata/project-metadata.{release}.json")
    publication["solanaTokenMetadataUri"] = solana_url
    publication["status"] = "r2_versioned_public_assets_published"
    project["image"] = logo_url
    project.setdefault("productionContracts", {}).setdefault("solanaMainnet", {})["tokenMetadataUri"] = solana_url
    project_bytes = (json.dumps(project, indent=2, ensure_ascii=False) + "\n").encode()
    project_hash = digest(project_bytes)
    project_key = f"metadata/project-metadata.{release}.json"

    objects = [
        (logo_key, logo, "image/svg+xml", logo_hash),
        (solana_key, solana_bytes, "application/json", solana_hash),
        (project_key, project_bytes, "application/json", project_hash),
    ]
    for key, body, mime, sha in objects:
        try:
            head = s3.head_object(Bucket=bucket, Key=key)
            if (head.get("Metadata") or {}).get("sha256") != sha:
                raise SystemExit(f"Refusing to overwrite {key}; use a new release ID.")
            print(f"EXISTS with matching hash: {key}")
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            status = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code not in {"404", "NoSuchKey", "NotFound"} and status != 404:
                raise
            s3.put_object(
                Bucket=bucket, Key=key, Body=body, ContentType=mime,
                CacheControl="public, max-age=31536000, immutable",
                Metadata={"sha256": sha, "release-id": release},
            )
            print(f"UPLOADED: {key}")

    manifest = {
        "releaseId": release,
        "bucket": bucket,
        "imageUri": logo_url,
        "metadataUri": url(base, project_key),
        "solanaTokenMetadataUri": solana_url,
        "objects": [{"key": k, "url": url(base, k), "sha256": h, "contentType": m} for k, _, m, h in objects],
    }
    for item in manifest["objects"]:
        verify(item["url"], item["sha256"])
        print(f"VERIFIED: {item['url']} sha256={item['sha256']}")

    target = ROOT / "deployments" / f"balmz-r2-public-assets-{release}.json"
    target.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Manifest: {target.relative_to(ROOT)}")
    print("Public assets published. No blockchain transaction or on-chain metadata update was performed.")

if __name__ == "__main__":
    main()
