import asyncio
import base64
import json
import sys
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


def b64url(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


class FakeRequest:
    def __init__(self, body: bytes, headers: dict):
        self._body = body
        self.headers = headers

    async def body(self):
        return self._body


class SignupGuardTests(unittest.TestCase):
    def test_neon_auth_rejects_valid_identity_without_approved_wallet_profile(self):
        fake_key = type("FakeSigningKey", (), {"key": object(), "algorithm_name": "RS256"})()
        with (
            patch.object(main, "NEON_JWKS_CLIENT") as jwks,
            patch.object(main, "NEON_AUTH_BASE_URL", ""),
            patch.object(main.jwt, "get_unverified_header", return_value={"alg": "RS256", "kid": "test-key"}),
            patch.object(main.jwt, "decode", return_value={
                "sub": "new-subject", "email": "new-user@example.com", "exp": 9999999999
            }),
            patch.object(main, "get_user", return_value=None),
            patch.object(main, "provision_identity") as provision,
        ):
            jwks.get_signing_key_from_jwt.return_value = fake_key
            with self.assertRaises(main.HTTPException) as caught:
                main.neon_auth_user("valid.jwt")
        self.assertEqual(caught.exception.status_code, 403)
        provision.assert_not_called()

    def test_webhook_denies_identity_without_approved_profile(self):
        payload = {"event_type": "user.before_create", "user": {"email": "new-user@example.com"}}
        request = FakeRequest(json.dumps(payload).encode(), {})
        with patch.object(main, "_verify_neon_auth_webhook", return_value=payload), \
             patch.object(main, "get_user", return_value=None):
            response = asyncio.run(main.neon_auth_webhook(request))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.body), {
            "allowed": False,
            "error_code": "ACCOUNT_APPROVAL_REQUIRED",
            "error_message": "World Wallet registration is closed. Contact the administrator for access.",
        })

    def test_webhook_allows_existing_approved_profile(self):
        payload = {"event_type": "user.before_create", "user": {"email": "existing@example.com"}}
        request = FakeRequest(json.dumps(payload).encode(), {})
        with patch.object(main, "_verify_neon_auth_webhook", return_value=payload), \
             patch.object(main, "get_user", return_value={"id": "user-1", "wallet_id": "wallet-1"}):
            response = asyncio.run(main.neon_auth_webhook(request))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.body), {"allowed": True})

    def test_webhook_signature_verifies_detached_ed25519_payload(self):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

        private_key = Ed25519PrivateKey.generate()
        public_key = private_key.public_key()
        timestamp = str(int(time.time() * 1000))
        raw_body = json.dumps({"event_type": "user.before_create", "user": {"email": "a@example.com"}}).encode()
        protected = b64url(json.dumps({"alg": "EdDSA", "kid": "test-kid"}, separators=(",", ":")).encode())
        payload_b64 = b64url(raw_body)
        signed_payload_b64 = b64url(f"{timestamp}.{payload_b64}".encode())
        signing_input = f"{protected}.{signed_payload_b64}".encode("ascii")
        signature = b64url(private_key.sign(signing_input))
        detached = f"{protected}..{signature}"
        headers = {
            "x-neon-signature": detached,
            "x-neon-signature-kid": "test-kid",
            "x-neon-timestamp": timestamp,
        }
        fake_signing_key = SimpleNamespace(key=public_key, algorithm_name="EdDSA")
        fake_jwks = SimpleNamespace(get_signing_key=lambda _kid: fake_signing_key)
        with patch.object(main, "NEON_JWKS_CLIENT", fake_jwks):
            parsed = main._verify_neon_auth_webhook(raw_body, headers)
        self.assertEqual(parsed["event_type"], "user.before_create")
        self.assertEqual(parsed["user"]["email"], "a@example.com")

    def test_webhook_signature_rejects_stale_timestamp(self):
        raw_body = b'{"event_type":"user.before_create"}'
        headers = {
            "x-neon-signature": "e30..eA",
            "x-neon-signature-kid": "test-kid",
            "x-neon-timestamp": str(int(time.time() * 1000) - 600000),
        }
        with self.assertRaisesRegex(ValueError, "timestamp"):
            main._verify_neon_auth_webhook(raw_body, headers)


if __name__ == "__main__":
    unittest.main()
