"""Read-only OKX DEX quote checks for the BALMZ Ethereum Mainnet pool.

All OKX signing material remains server-side. This module never requests an
approval transaction, builds a swap transaction, signs, or broadcasts.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

import httpx


BALMZ_ETHEREUM_CONTRACT = "0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40"
WETH_ETHEREUM_CONTRACT = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"
OKX_NATIVE_ETH_ADDRESS = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
OKX_UNISWAP_V3_SOURCE_ID = "53"
OKX_QUOTE_ENDPOINT = "/api/v5/dex/aggregator/quote"
DEFAULT_OKX_BASE_URL = "https://web3.okx.com"
MAX_QUOTE_INPUT = Decimal("1000000000000")
MAX_PRICE_IMPACT_RATIO = Decimal("0.15")


class BalmzOkxQuoteError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _positive_amount_base_units(amount: object) -> int:
    if not isinstance(amount, (str, int, Decimal)) or isinstance(amount, bool):
        raise BalmzOkxQuoteError("invalid_amount", "Enter a valid positive amount.")
    try:
        parsed = Decimal(str(amount).strip())
    except (InvalidOperation, ValueError):
        raise BalmzOkxQuoteError("invalid_amount", "Enter a valid positive amount.") from None
    if not parsed.is_finite() or parsed <= 0 or parsed > MAX_QUOTE_INPUT:
        raise BalmzOkxQuoteError("invalid_amount", "The amount is outside the supported quote range.")
    scaled = parsed * (Decimal(10) ** 18)
    if scaled != scaled.to_integral_value():
        raise BalmzOkxQuoteError("invalid_amount", "BALMZ and WETH quote amounts support at most 18 decimal places.")
    return int(scaled)


def _quote_path(params: dict[str, str]) -> str:
    return OKX_QUOTE_ENDPOINT + "?" + urlencode(params)


def _signed_headers(*, api_key: str, secret: str, passphrase: str, timestamp: str, request_path: str) -> dict[str, str]:
    prehash = timestamp + "GET" + request_path
    digest = hmac.new(secret.encode("utf-8"), prehash.encode("utf-8"), hashlib.sha256).digest()
    signature = base64.b64encode(digest).decode("ascii")
    return {
        "OK-ACCESS-KEY": api_key,
        "OK-ACCESS-SIGN": signature,
        "OK-ACCESS-TIMESTAMP": timestamp,
        "OK-ACCESS-PASSPHRASE": passphrase,
        "Accept": "application/json",
    }


def _route_uses_uniswap_v3_balzm_weth(data: dict) -> bool:
    routers = data.get("dexRouterList")
    if not isinstance(routers, list):
        return False
    expected_pair = {
        BALMZ_ETHEREUM_CONTRACT.lower(),
        WETH_ETHEREUM_CONTRACT.lower(),
        OKX_NATIVE_ETH_ADDRESS.lower(),
    }
    for router in routers:
        if not isinstance(router, dict):
            continue
        sub_routes = router.get("subRouterList")
        if not isinstance(sub_routes, list):
            continue
        for sub_route in sub_routes:
            if not isinstance(sub_route, dict):
                continue
            protocols = sub_route.get("dexProtocol")
            if not isinstance(protocols, list) or not any(
                isinstance(protocol, dict)
                and str(protocol.get("dexName", "")).strip().lower() == "uniswap v3"
                for protocol in protocols
            ):
                continue
            from_token = sub_route.get("fromToken") or {}
            to_token = sub_route.get("toToken") or {}
            from_address = str(from_token.get("tokenContractAddress", "")).lower()
            to_address = str(to_token.get("tokenContractAddress", "")).lower()
            # The OKX route response can expose native ETH or its WETH
            # representation. BALMZ must be the other end of the same hop.
            if (
                from_address == BALMZ_ETHEREUM_CONTRACT.lower()
                and to_address in expected_pair - {BALMZ_ETHEREUM_CONTRACT.lower()}
            ) or (
                to_address == BALMZ_ETHEREUM_CONTRACT.lower()
                and from_address in expected_pair - {BALMZ_ETHEREUM_CONTRACT.lower()}
            ):
                return True
    return False


def get_balmz_okx_dex_quote(
    *,
    amount: object,
    from_symbol: str,
    to_symbol: str,
    api_key: str | None = None,
    secret: str | None = None,
    passphrase: str | None = None,
    base_url: str | None = None,
    http_get=None,
    now=None,
) -> dict:
    """Request and validate an OKX Uniswap V3 quote for BALMZ/ETH.

    Only the OKX Uniswap V3 source is queried. ETH is represented using the
    native-token sentinel; OKX's route must resolve the actual hop through WETH.
    """
    from_asset = str(from_symbol or "").strip().upper()
    to_asset = str(to_symbol or "").strip().upper()
    if {from_asset, to_asset} != {"BALMZ", "ETH"}:
        raise BalmzOkxQuoteError(
            "unsupported_pair",
            "OKX pool verification currently supports only BALMZ ↔ ETH on Ethereum Mainnet.",
        )

    amount_base_units = _positive_amount_base_units(amount)
    api_key = (api_key if api_key is not None else os.getenv("OKX_ONCHAIN_API_KEY", "")).strip()
    secret = (secret if secret is not None else os.getenv("OKX_ONCHAIN_API_SECRET", "")).strip()
    passphrase = (passphrase if passphrase is not None else os.getenv("OKX_ONCHAIN_API_PASSPHRASE", "")).strip()
    base_url = (base_url or os.getenv("OKX_ONCHAIN_BASE_URL") or DEFAULT_OKX_BASE_URL).strip().rstrip("/")
    if not api_key or not secret or not passphrase:
        raise BalmzOkxQuoteError(
            "okx_api_not_configured",
            "OKX DEX quote access is not configured. Add the three OKX Onchain API credentials to backend-only secrets.",
            status_code=503,
        )
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?", base_url):
        raise BalmzOkxQuoteError("invalid_okx_host", "The configured OKX DEX host must be a valid HTTPS origin.", 503)

    address_by_symbol = {
        "BALMZ": BALMZ_ETHEREUM_CONTRACT,
        "ETH": OKX_NATIVE_ETH_ADDRESS,
    }
    params = {
        "chainIndex": "1",
        "swapMode": "exactIn",
        "amount": str(amount_base_units),
        "fromTokenAddress": address_by_symbol[from_asset],
        "toTokenAddress": address_by_symbol[to_asset],
        # OKX documents liquidity source id 53 as Uniswap V3.
        "dexIds": OKX_UNISWAP_V3_SOURCE_ID,
        # Reject routes with price impact above 15% rather than increasing
        # slippage tolerance to force a thin-liquidity swap through.
        "priceImpactProtectionPercentage": str(MAX_PRICE_IMPACT_RATIO),
    }
    request_path = _quote_path(params)
    timestamp_value = now or datetime.now(timezone.utc)
    timestamp = timestamp_value.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    headers = _signed_headers(
        api_key=api_key,
        secret=secret,
        passphrase=passphrase,
        timestamp=timestamp,
        request_path=request_path,
    )
    get = http_get or httpx.get
    try:
        response = get(
            base_url + request_path,
            headers=headers,
            timeout=15.0,
        )
        if hasattr(response, "raise_for_status"):
            response.raise_for_status()
        payload = response.json()
    except BalmzOkxQuoteError:
        raise
    except Exception:
        raise BalmzOkxQuoteError(
            "okx_quote_unavailable",
            "OKX did not return a usable quote. No transaction or token approval was requested.",
            status_code=502,
        ) from None

    if not isinstance(payload, dict) or str(payload.get("code")) != "0":
        raise BalmzOkxQuoteError(
            "okx_quote_rejected",
            "OKX rejected the quote request or returned no eligible route. Check the API project permissions and the BALMZ/WETH pool liquidity.",
            status_code=502,
        )
    rows = payload.get("data")
    quote = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not quote:
        raise BalmzOkxQuoteError(
            "no_okx_route",
            "OKX returned no route for this BALMZ amount on Ethereum Mainnet.",
            status_code=409,
        )
    if str(quote.get("chainIndex", "")) != "1" or str(quote.get("swapMode", "")) != "exactIn":
        raise BalmzOkxQuoteError("okx_quote_scope_mismatch", "OKX returned a quote for a different chain or swap mode.", 502)
    try:
        returned_input_amount = int(str(quote.get("fromTokenAmount", "")))
    except (ValueError, TypeError):
        returned_input_amount = -1
    if returned_input_amount != amount_base_units:
        raise BalmzOkxQuoteError("okx_input_amount_mismatch", "OKX did not quote the exact requested input amount.", 502)

    returned_from = quote.get("fromToken") if isinstance(quote.get("fromToken"), dict) else {}
    returned_to = quote.get("toToken") if isinstance(quote.get("toToken"), dict) else {}
    expected_from = address_by_symbol[from_asset].lower()
    expected_to = address_by_symbol[to_asset].lower()
    actual_from = str(returned_from.get("tokenContractAddress", "")).lower()
    actual_to = str(returned_to.get("tokenContractAddress", "")).lower()
    # OKX may normalize native ETH to WETH in the aggregate quote metadata.
    if from_asset == "ETH" and actual_from == WETH_ETHEREUM_CONTRACT.lower():
        pass
    elif actual_from != expected_from:
        raise BalmzOkxQuoteError("okx_input_mismatch", "OKX returned a quote for a different input token.", 502)
    if to_asset == "ETH" and actual_to == WETH_ETHEREUM_CONTRACT.lower():
        pass
    elif actual_to != expected_to:
        raise BalmzOkxQuoteError("okx_output_mismatch", "OKX returned a quote for a different output token.", 502)
    for returned_token, symbol in ((returned_from, from_asset), (returned_to, to_asset)):
        if str(returned_token.get("decimal", "")) != "18":
            raise BalmzOkxQuoteError("okx_decimal_mismatch", f"OKX returned unexpected decimals for {symbol}.", 502)

    raw_price_impact = quote.get("priceImpactPercentage")
    if raw_price_impact is None or str(raw_price_impact).strip().lower() in {"", "null", "none"}:
        raise BalmzOkxQuoteError(
            "price_impact_too_high",
            "OKX did not provide a measurable price impact, so the quote is blocked.",
            409,
        )
    try:
        amount_out_raw = int(str(quote.get("toTokenAmount", "")))
        price_impact = Decimal(str(raw_price_impact))
    except (ValueError, InvalidOperation):
        raise BalmzOkxQuoteError("malformed_okx_quote", "OKX returned malformed output or price-impact data.", 502) from None
    if amount_out_raw <= 0:
        raise BalmzOkxQuoteError("zero_okx_output", "OKX returned zero output for this amount.", 409)
    if not price_impact.is_finite() or price_impact < 0 or price_impact > MAX_PRICE_IMPACT_RATIO:
        raise BalmzOkxQuoteError(
            "price_impact_too_high",
            "OKX did not provide a usable quote within the 15% price-impact safety limit.",
            409,
        )
    if returned_from.get("isHoneyPot") is True or returned_to.get("isHoneyPot") is True:
        raise BalmzOkxQuoteError("okx_risk_flag", "OKX risk screening flagged the token pair. The quote is blocked.", 409)

    if not _route_uses_uniswap_v3_balzm_weth(quote):
        raise BalmzOkxQuoteError(
            "uniswap_v3_pair_route_not_found",
            "OKX did not confirm a Uniswap V3 route that directly connects BALMZ and WETH. The pool is not verified as usable by OKX.",
            409,
        )

    return {
        "provider": "OKX DEX",
        "chainIndex": "1",
        "chainName": "Ethereum",
        "fromSymbol": from_asset,
        "toSymbol": to_asset,
        "fromTokenAddress": BALMZ_ETHEREUM_CONTRACT if from_asset == "BALMZ" else WETH_ETHEREUM_CONTRACT,
        "toTokenAddress": BALMZ_ETHEREUM_CONTRACT if to_asset == "BALMZ" else WETH_ETHEREUM_CONTRACT,
        "amountInBaseUnits": str(amount_base_units),
        "amountOutBaseUnits": str(amount_out_raw),
        "amountOut": str(Decimal(amount_out_raw) / (Decimal(10) ** 18)),
        "priceImpactRatio": str(price_impact),
        "estimatedGas": quote.get("estimateGasFee"),
        "tradeFeeUsd": quote.get("tradeFee"),
        "routeVerified": True,
        "routeProtocol": "Uniswap V3",
        "specificPoolAddressVerified": False,
        "specificPoolAddress": None,
        "poolAddress": None,
        "maxPriceImpactRatio": str(MAX_PRICE_IMPACT_RATIO),
        "quotedAt": timestamp,
        "executionEnabled": False,
        "note": "OKX confirmed a Uniswap V3 BALMZ/WETH route. The OKX quote schema does not disclose the exact pool address, so the specific 0.05% pool address is not asserted by this response.",
    }
