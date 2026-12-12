import base64
import hashlib
import hmac
import unittest
from datetime import datetime, timezone
from urllib.parse import urlparse, parse_qs

try:
    from services.api.balmz_okx_quote import (
        BALMZ_ETHEREUM_CONTRACT,
        OKX_NATIVE_ETH_ADDRESS,
        WETH_ETHEREUM_CONTRACT,
        BalmzOkxQuoteError,
        get_balmz_okx_dex_quote,
        _signed_headers,
    )
except ModuleNotFoundError:
    from balmz_okx_quote import (
        BALMZ_ETHEREUM_CONTRACT,
        OKX_NATIVE_ETH_ADDRESS,
        WETH_ETHEREUM_CONTRACT,
        BalmzOkxQuoteError,
        get_balmz_okx_dex_quote,
        _signed_headers,
    )

class FakeResponse:
    def __init__(self, payload):
        self._payload = payload
    def raise_for_status(self):
        return None
    def json(self):
        return self._payload

def okx_quote_payload(*, from_address=None, to_address=None, from_amount="1000000000000000000", price_impact="0.02", honeypot=False):
    from_address = from_address or BALMZ_ETHEREUM_CONTRACT
    to_address = to_address or WETH_ETHEREUM_CONTRACT
    return {
        "code": "0",
        "data": [{
            "chainIndex": "1",
            "swapMode": "exactIn",
            "fromTokenAmount": from_amount,
            "fromToken": {
                "tokenContractAddress": from_address,
                "isHoneyPot": honeypot,
                "decimal": "18",
            },
            "toToken": {
                "tokenContractAddress": to_address,
                "isHoneyPot": False,
                "decimal": "18",
            },
            "toTokenAmount": "1000000000000000000",
            "priceImpactPercentage": price_impact,
            "estimateGasFee": "150000",
            "tradeFee": "0.50",
            "dexRouterList": [{
                "subRouterList": [{
                    "dexProtocol": [{"dexName": "Uniswap V3", "percent": "100"}],
                    "fromToken": {"tokenContractAddress": from_address},
                    "toToken": {"tokenContractAddress": to_address},
                }]
            }],
        }],
    }

class BalmzOkxQuoteTests(unittest.TestCase):
    def test_signs_the_full_get_request_path(self):
        now = datetime(2026, 12, 12, 12, 0, tzinfo=timezone.utc)
        headers = _signed_headers(
            api_key="key",
            secret="secret",
            passphrase="pass",
            timestamp="2026-12-12T12:00:00.000Z",
            request_path="/api/v5/dex/aggregator/quote?chainIndex=1",
        )
        expected = base64.b64encode(hmac.new(
            b"secret",
            b"2026-12-12T12:00:00.000ZGET/api/v5/dex/aggregator/quote?chainIndex=1",
            hashlib.sha256,
        ).digest()).decode()
        self.assertEqual(headers["OK-ACCESS-SIGN"], expected)
        self.assertEqual(headers["OK-ACCESS-KEY"], "key")

    def test_rejects_non_balzm_eth_pairs(self):
        with self.assertRaises(BalmzOkxQuoteError) as caught:
            get_balmz_okx_dex_quote(amount="1", from_symbol="BALMZ", to_symbol="USDT",
                api_key="key", secret="secret", passphrase="pass", http_get=lambda *a, **k: None)
        self.assertEqual(caught.exception.code, "unsupported_pair")

    def test_requires_server_credentials(self):
        with self.assertRaises(BalmzOkxQuoteError) as caught:
            get_balmz_okx_dex_quote(amount="1", from_symbol="BALMZ", to_symbol="ETH",
                api_key="", secret="", passphrase="", http_get=lambda *a, **k: None)
        self.assertEqual(caught.exception.code, "okx_api_not_configured")
        self.assertEqual(caught.exception.status_code, 503)

    def test_rejects_invalid_amounts_before_network_request(self):
        for amount in ("0", "-1", "1.0000000000000000001", "NaN", "Infinity", "bad"):
            calls = []
            with self.assertRaises(BalmzOkxQuoteError) as caught:
                get_balmz_okx_dex_quote(amount=amount, from_symbol="BALMZ", to_symbol="ETH",
                    api_key="key", secret="secret", passphrase="pass",
                    http_get=lambda *a, **k: calls.append((a, k)))
            self.assertEqual(caught.exception.code, "invalid_amount")
            self.assertEqual(calls, [])

    def test_returns_quote_only_when_okx_confirms_the_uniswap_v3_pair_route(self):
        captured = {}
        def fake_get(url, headers, timeout):
            captured["url"] = url
            captured["headers"] = headers
            captured["timeout"] = timeout
            return FakeResponse(okx_quote_payload(from_amount="1250000000000000000"))
        result = get_balmz_okx_dex_quote(
            amount="1.25", from_symbol="BALMZ", to_symbol="ETH",
            api_key="key", secret="secret", passphrase="pass",
            http_get=fake_get,
            now=datetime(2026, 12, 12, 12, 0, tzinfo=timezone.utc),
        )
        self.assertEqual(result["provider"], "OKX DEX")
        self.assertEqual(result["routeProtocol"], "Uniswap V3")
        self.assertTrue(result["routeVerified"])
        self.assertFalse(result["specificPoolAddressVerified"])
        self.assertFalse(result["executionEnabled"])
        self.assertEqual(result["amountInBaseUnits"], "1250000000000000000")
        query = parse_qs(urlparse(captured["url"]).query)
        self.assertEqual(query["chainIndex"], ["1"])
        self.assertEqual(query["dexIds"], ["53"])
        self.assertEqual(query["priceImpactProtectionPercentage"], ["0.15"])
        self.assertEqual(captured["timeout"], 15.0)
        self.assertNotIn("secret", captured["url"])

    def test_accepts_native_eth_metadata_when_okx_route_resolves_to_weth(self):
        def fake_get(url, headers, timeout):
            return FakeResponse(okx_quote_payload(
                from_address=OKX_NATIVE_ETH_ADDRESS,
                to_address=BALMZ_ETHEREUM_CONTRACT,
            ))
        result = get_balmz_okx_dex_quote(
            amount="1", from_symbol="ETH", to_symbol="BALMZ",
            api_key="key", secret="secret", passphrase="pass", http_get=fake_get,
        )
        self.assertEqual(result["fromSymbol"], "ETH")
        self.assertEqual(result["toSymbol"], "BALMZ")

    def test_rejects_when_okx_does_not_return_uniswap_v3(self):
        payload = okx_quote_payload()
        payload["data"][0]["dexRouterList"][0]["subRouterList"][0]["dexProtocol"] = [
            {"dexName": "SushiSwap", "percent": "100"}
        ]
        with self.assertRaises(BalmzOkxQuoteError) as caught:
            get_balmz_okx_dex_quote(amount="1", from_symbol="BALMZ", to_symbol="ETH",
                api_key="key", secret="secret", passphrase="pass",
                http_get=lambda *a, **k: FakeResponse(payload))
        self.assertEqual(caught.exception.code, "uniswap_v3_pair_route_not_found")

    def test_rejects_high_or_unknown_price_impact_and_risk_flags(self):
        for impact, honeypot, expected in (
            ("0.16", False, "price_impact_too_high"),
            ("null", False, "price_impact_too_high"),
            ("0.02", True, "okx_risk_flag"),
        ):
            with self.subTest(impact=impact, honeypot=honeypot):
                payload = okx_quote_payload(price_impact=impact, honeypot=honeypot)
                with self.assertRaises(BalmzOkxQuoteError) as caught:
                    get_balmz_okx_dex_quote(amount="1", from_symbol="BALMZ", to_symbol="ETH",
                        api_key="key", secret="secret", passphrase="pass",
                        http_get=lambda *a, **k: FakeResponse(payload))
                self.assertEqual(caught.exception.code, expected)

    def test_rejects_wrong_token_returned_by_okx(self):
        payload = okx_quote_payload(to_address="0x0000000000000000000000000000000000000001")
        with self.assertRaises(BalmzOkxQuoteError) as caught:
            get_balmz_okx_dex_quote(amount="1", from_symbol="BALMZ", to_symbol="ETH",
                api_key="key", secret="secret", passphrase="pass",
                http_get=lambda *a, **k: FakeResponse(payload))
        self.assertEqual(caught.exception.code, "okx_output_mismatch")

if __name__ == "__main__":
    unittest.main()
