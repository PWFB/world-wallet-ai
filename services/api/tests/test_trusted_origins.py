import unittest

from main import DEFAULT_TRUSTED_ORIGINS, TRUSTED_ORIGINS, _build_trusted_origins, _neon_auth_origin


class TrustedOriginTests(unittest.TestCase):
    def test_production_and_native_webview_origins_are_explicitly_allowed(self):
        origins = _build_trusted_origins("")
        self.assertIn("https://world-wallet-ai-frontend-5ucs.onrender.com", origins)
        self.assertIn("https://world-wallet-ai-frontend.onrender.com", origins)
        self.assertIn("capacitor://localhost", origins)
        self.assertIn("ionic://localhost", origins)
        self.assertIn("https://localhost", origins)
        self.assertIn("http://localhost", origins)

    def test_custom_allowlist_keeps_production_origin_without_wildcards(self):
        origins = _build_trusted_origins("https://example.test")
        self.assertIn("https://example.test", origins)
        self.assertIn("https://world-wallet-ai-frontend-5ucs.onrender.com", origins)
        self.assertIn("https://world-wallet-ai-frontend.onrender.com", origins)
        self.assertNotIn("*", origins)

    def test_neon_auth_relay_prefers_current_render_frontend_origin(self):
        self.assertEqual(
            _neon_auth_origin(),
            "https://world-wallet-ai-frontend-5ucs.onrender.com",
        )

    def test_default_origins_do_not_use_wildcards(self):
        self.assertNotIn("*", DEFAULT_TRUSTED_ORIGINS)


if __name__ == "__main__":
    unittest.main()
