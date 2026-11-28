import os
import sys
import unittest
from contextlib import nullcontext
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


class SettlementAndWalletToolTests(unittest.TestCase):
    def test_bnb_rpc_health_reports_verified_chain_and_contract_precision(self):
        with patch.object(main, "_BNB_HEALTH_CACHE", {"checked_at": 0.0, "result": None}), \
             patch.object(main.time, "monotonic", return_value=100.0), \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "USDT_BSC_CONTRACT", "0x" + "5" * 40), \
             patch.object(main, "require_bnb_rpc", return_value=56) as chain_check, \
             patch.object(main, "verified_erc20_decimals", return_value=18) as decimals_check, \
             patch.object(main, "evm_block_number", return_value=45000000) as block_check:
            result = main.bnb_rpc_health()
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["chain_id"], 56)
        self.assertTrue(result["rpc_verified"])
        self.assertEqual(result["decimals"], 18)
        self.assertEqual(result["latest_block"], 45000000)
        self.assertTrue(result["read_only"])
        chain_check.assert_called_once_with("https://bnb.example")
        decimals_check.assert_called_once_with("https://bnb.example", "0x" + "5" * 40, "bnb", chain_checked=True)
        block_check.assert_called_once_with("https://bnb.example")

    def test_bnb_rpc_health_fails_closed_before_contract_read_on_wrong_chain(self):
        with patch.object(main, "_BNB_HEALTH_CACHE", {"checked_at": 0.0, "result": None}), \
             patch.object(main.time, "monotonic", return_value=100.0), \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "USDT_BSC_CONTRACT", "0x" + "5" * 40), \
             patch.object(main, "require_bnb_rpc", side_effect=ValueError("wrong chain")), \
             patch.object(main, "verified_erc20_decimals") as decimals_check, \
             patch.object(main, "evm_block_number") as block_check:
            with self.assertRaises(main.HTTPException) as caught:
                main.bnb_rpc_health()
        self.assertEqual(caught.exception.status_code, 503)
        decimals_check.assert_not_called()
        block_check.assert_not_called()

    def test_wallet_sync_route_is_registered_on_sync_handler_only(self):
        sync_routes = [
            route for route in main.app.routes
            if getattr(route, "path", None) == "/api/v1/wallet/sync"
            and "POST" in (getattr(route, "methods", set()) or set())
        ]
        self.assertEqual(len(sync_routes), 1)
        self.assertIs(sync_routes[0].endpoint, main.sync_wallet)
        self.assertNotIn(main._chain_heights, [route.endpoint for route in main.app.routes])
        self.assertNotIn(main.wallet_asset_symbol, [route.endpoint for route in main.app.routes])

    def test_bitcoin_mainnet_address_validation_accepts_known_legacy_address(self):
        self.assertTrue(main.valid_bitcoin_address("1BoatSLRHtKNngkdXEeobR76b53LETtpyT"))

    def test_bitcoin_balance_rejects_invalid_address_before_network_request(self):
        with patch.object(main.httpx, "get") as get:
            with self.assertRaisesRegex(ValueError, "Invalid Bitcoin Mainnet address"):
                main.btc_balance("not-a-bitcoin-address")
        get.assert_not_called()

    def test_bitcoin_transaction_sync_rejects_invalid_address_before_network_request(self):
        with patch.object(main.httpx, "get") as get:
            with self.assertRaisesRegex(ValueError, "Invalid Bitcoin Mainnet address"):
                main.bitcoin_address_transactions("not-a-bitcoin-address")
        get.assert_not_called()

    def test_bitcoin_balance_uses_confirmed_chain_statistics_only(self):
        class Response:
            def raise_for_status(self):
                return None
            def json(self):
                return {
                    "chain_stats": {"funded_txo_sum": 250000000, "spent_txo_sum": 50000000},
                    "mempool_stats": {"funded_txo_sum": 900000000, "spent_txo_sum": 0},
                }

        address = "1BoatSLRHtKNngkdXEeobR76b53LETtpyT"
        with patch.object(main.httpx, "get", return_value=Response()) as get:
            self.assertEqual(main.btc_balance(address), 2.0)
        get.assert_called_once_with(f"https://blockstream.info/api/address/{address}", timeout=10)

    def test_exact_base_units_accepts_supported_precision(self):
        self.assertEqual(main.exact_base_units(Decimal("1.25"), 8), 125000000)
        self.assertEqual(main.exact_base_units(Decimal("0.000001"), 6), 1)

    def test_exact_base_units_rejects_rounding(self):
        with self.assertRaises(main.HTTPException) as caught:
            main.exact_base_units(Decimal("0.000000001"), 8)
        self.assertEqual(caught.exception.status_code, 409)

    def test_exact_base_units_rejects_non_finite_values(self):
        with self.assertRaises(main.HTTPException):
            main.exact_base_units(Decimal("NaN"), 18)

    def test_confirmation_threshold_is_bounded(self):
        with patch.dict(os.environ, {"WORLD_WALLET_BTC_CONFIRMATIONS": "0"}):
            with self.assertRaises(main.HTTPException) as caught:
                main.required_confirmations("WORLD_WALLET_BTC_CONFIRMATIONS")
        self.assertEqual(caught.exception.status_code, 503)

    def test_abi_text_decoder_reads_dynamic_token_metadata(self):
        payload = (32).to_bytes(32, "big") + (4).to_bytes(32, "big") + b"TEST" + (b"\x00" * 28)
        self.assertEqual(main._abi_text_value("0x" + payload.hex()), "TEST")

    def test_sepolia_is_excluded_from_production_reserve_snapshot(self):
        address = "0x" + "1" * 40
        # Keep this test focused on Sepolia exclusion: provide a healthy empty
        # wallet-liability ledger and token registry so unrelated database
        # availability warnings do not affect the assertion.
        connection = Mock()
        connection.execute.return_value.fetchall.return_value = []
        with patch.object(main, "configured_addresses", return_value=[{"network": "sepolia", "address": address, "label": "testnet"}]), \
             patch.object(main, "db", side_effect=lambda: nullcontext(connection)):
            result = main.wallet_proof_of_reserves({"wallet_id": "wallet_test"})
        self.assertEqual(result["reserves"], [])
        self.assertFalse(result["audited"])
        self.assertFalse(result["liabilities_included"])
        self.assertIn("sepolia", result["excluded_networks"])
        self.assertEqual(result["warnings"], [])

    def test_wallet_liability_snapshot_keeps_reserved_balance_inside_total(self):
        rows = [
            ("USDT", "Tether USD", "125.500000", "25.500000"),
            ("BTC", "Bitcoin", "0.25", "0"),
        ]
        liabilities, invalid = main._build_wallet_liability_snapshot(rows)
        self.assertEqual(invalid, 0)
        self.assertEqual(liabilities[0]["total_balance"], "125.500000")
        self.assertEqual(liabilities[0]["reserved_balance"], "25.500000")
        self.assertEqual(liabilities[0]["available_balance"], "100.000000")
        self.assertEqual(liabilities[1]["available_balance"], "0.25")

    def test_wallet_liability_snapshot_rejects_reserved_above_total(self):
        liabilities, invalid = main._build_wallet_liability_snapshot([
            ("USDT", "Tether USD", "10", "11")
        ])
        self.assertEqual(liabilities, [])
        self.assertEqual(invalid, 1)

    def test_ethereum_mainnet_rpc_requires_chain_id_one(self):
        with patch.object(main, "evm_chain_id", return_value=1):
            self.assertEqual(main.require_ethereum_mainnet_rpc("https://rpc.example"), 1)
        with patch.object(main, "evm_chain_id", return_value=11155111):
            with self.assertRaisesRegex(ValueError, "mainnet chain ID 1"):
                main.require_ethereum_mainnet_rpc("https://rpc.example")

    def test_sepolia_asset_symbol_is_not_mainnet_eth(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException):
            main.validate_asset_network("ETH", "sepolia")
        self.assertEqual(main.validate_asset_network("BALMZ-SEP", "sepolia"), ("BALMZ-SEP", "sepolia"))

    def test_usdt_asset_is_canonicalized_by_network(self):
        from fastapi import HTTPException
        self.assertEqual(main.validate_asset_network("USDT", "ethereum"), ("USDT", "ethereum"))
        self.assertEqual(main.validate_asset_network("USDT", "bnb"), ("USDT-BNB", "bnb"))
        self.assertEqual(main.validate_asset_network("USDT-BNB", "bnb"), ("USDT-BNB", "bnb"))
        with self.assertRaises(HTTPException):
            main.validate_asset_network("USDT-BNB", "ethereum")

    def test_bnb_address_inspection_stops_before_balance_on_wrong_chain(self):
        address = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("BNB balance must not be read from the wrong chain")

        with patch.object(main, "rpc_call", side_effect=fake_rpc):
            with self.assertRaises(main.HTTPException) as caught:
                main._inspect_evm_address(address, "bnb", "https://rpc.example")
        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_native_transaction_sync_stops_before_block_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("BNB blocks must not be queried on the wrong chain")

        with patch.object(main, "wallet_owns_network_address", return_value=True), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_native_transactions(
                {"wallet_id": "wallet_test"}, "https://rpc.example", "bnb", wallet_address=wallet
            )
        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_token_transaction_sync_stops_before_log_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("BNB token logs must not be queried on the wrong chain")

        with patch.object(main, "wallet_owns_network_address", return_value=True), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_token_transactions(
                {"wallet_id": "wallet_test"}, "https://rpc.example", "bnb",
                contract, "USDT-BNB", wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_single_address_balance_stops_on_wrong_chain(self):
        address = "0x" + "1" * 40
        calls = []
        fake_conn = Mock()
        fake_conn.execute.return_value.fetchone.side_effect = [("wallet_test",), (1,)]

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("BNB balance must not be read on the wrong chain")

        with patch.object(main, "db") as db, \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            db.return_value.__enter__.return_value = fake_conn
            with self.assertRaises(main.HTTPException) as caught:
                main.read_wallet_address_balance(
                    "wallet_test", "bnb", address, {"id": "user_test"}
                )

        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_contract_verification_stops_before_bytecode_read_on_wrong_chain(self):
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Contract bytecode must not be read on the wrong chain")

        with patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            with self.assertRaises(main.HTTPException) as caught:
                main.verify_contract(
                    SimpleNamespace(address="0x" + "1" * 40, network="bnb"),
                    {"id": "user_test"},
                )

        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_contract_inspection_stops_before_bytecode_read_on_wrong_chain(self):
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Contract bytecode must not be read on the wrong chain")

        with patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            with self.assertRaises(main.HTTPException) as caught:
                main.inspect_contract(
                    SimpleNamespace(address="0x" + "1" * 40, network="bnb"),
                    {"id": "user_test"},
                )

        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_proof_of_reserves_excludes_wrong_chain_rpc_data(self):
        address = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Reserve balances must not be read from the wrong chain")

        with patch.object(main, "configured_addresses", return_value=[
            {"network": "bnb", "address": address, "label": "primary"},
        ]), patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            result = main.wallet_proof_of_reserves({"wallet_id": "wallet_test"})

        self.assertEqual(result["reserves"], [])
        self.assertTrue(any("bnb: on-chain lookup failed" in warning for warning in result["warnings"]))
        self.assertEqual(calls, ["eth_chainId"])

    def test_signing_config_skips_bnb_token_metadata_on_wrong_chain(self):
        address = "0x" + "1" * 40
        with patch.object(main, "wallet_network_address", side_effect=lambda _user, network: address if network == "bnb" else None), \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "USDT_BSC_CONTRACT", "0x" + "2" * 40), \
             patch.object(main, "rpc_call", return_value=hex(1)), \
             patch.object(main, "erc20_decimals") as decimals:
            result = main.wallet_signing_config({"wallet_id": "wallet_test"})

        bnb = result["networks"]["bnb"]
        self.assertFalse(bnb["rpc_verified"])
        self.assertIsNone(bnb["chain_id"])
        self.assertIsNone(bnb["wallet_address"])
        self.assertIsNone(bnb["usdt_contract"])
        self.assertIsNone(bnb["usdt_decimals"])
        decimals.assert_not_called()

    def test_signing_config_exposes_bnb_fields_only_after_chain_56_verification(self):
        address = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        with patch.object(main, "wallet_network_address", side_effect=lambda _user, network: address if network == "bnb" else None), \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "USDT_BSC_CONTRACT", contract), \
             patch.object(main, "rpc_call", return_value=hex(56)), \
             patch.object(main, "erc20_decimals", return_value=18):
            result = main.wallet_signing_config({"wallet_id": "wallet_test"})

        self.assertEqual(result["networks"]["bnb"], {
            "rpc_verified": True,
            "chain_id": "0x38",
            "wallet_address": address,
            "usdt_contract": contract,
            "usdt_decimals": 18,
            "balmz_contract": None,
            "balmz_decimals": None,
        })


    def test_balmz_mainnet_contracts_are_added_only_when_configured_per_chain(self):
        eth_address = "0x" + "1" * 40
        bnb_address = "0x" + "2" * 40
        eth_contract = "0x" + "3" * 40
        bnb_contract = "0x" + "4" * 40
        with patch.object(main, "BALMZ_ETH_CONTRACT", eth_contract), \
             patch.object(main, "BALMZ_BNB_CONTRACT", bnb_contract):
            rows = main.wallet_sync_token_rows([], eth_address, bnb_address)

        self.assertIn(("BALMZ", "BALMZ Token", "ethereum", eth_contract, None, "active"), rows)
        self.assertIn(("BALMZ", "BALMZ Token", "bnb", bnb_contract, None, "active"), rows)
        self.assertEqual(main.wallet_asset_symbol("BALMZ", "ethereum"), "BALMZ")
        self.assertEqual(main.wallet_asset_symbol("BALMZ", "bnb"), "BALMZ-BNB")

    def test_balmz_mainnet_contract_is_not_invented_when_unconfigured(self):
        with patch.object(main, "BALMZ_ETH_CONTRACT", ""), \
             patch.object(main, "BALMZ_BNB_CONTRACT", ""):
            rows = main.wallet_sync_token_rows([], "0x" + "1" * 40, "0x" + "2" * 40)
        self.assertFalse(any(str(row[0]).upper() == "BALMZ" for row in rows))


    def test_balmz_request_is_qualified_to_bnb_asset_symbol(self):
        self.assertEqual(main.validate_asset_network("BALMZ", "bnb"), ("BALMZ-BNB", "bnb"))
        self.assertEqual(main.validate_asset_network("BALMZ-BNB", "bnb"), ("BALMZ-BNB", "bnb"))
        with self.assertRaises(main.HTTPException):
            main.validate_asset_network("BALMZ-BNB", "ethereum")

    def test_balmz_bnb_contract_is_required_for_bnb_settlement(self):
        tx_hash = "0x" + "a" * 64
        wallet = "0x" + "1" * 40
        destination = "0x" + "2" * 40
        contract = "0x" + "3" * 40
        tx = {"from": wallet, "to": contract, "value": "0x0"}
        receipt = {
            "status": "0x1", "blockNumber": "0x64", "blockHash": "0xabc",
            "logs": [{
                "address": contract,
                "topics": [
                    main.ERC20_TRANSFER_TOPIC,
                    "0x" + "0" * 24 + wallet[2:],
                    "0x" + "0" * 24 + destination[2:],
                ],
                "data": hex(125 * 10**18),
            }],
        }

        def fake_rpc(_url, method, _params):
            if method == "eth_getTransactionByHash": return tx
            if method == "eth_getTransactionReceipt": return receipt
            if method == "eth_blockNumber": return "0x66"
            if method == "eth_getBlockByNumber": return {"hash": "0xabc"}
            raise AssertionError("Unexpected RPC method: " + method)

        with patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "BALMZ_BNB_CONTRACT", contract), \
             patch.object(main, "require_bnb_rpc", return_value=56), \
             patch.object(main, "verified_erc20_decimals", return_value=18), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            result = main.verify_evm_settlement(
                tx_hash, "BALMZ-BNB", "bnb", destination, Decimal("125"), wallet
            )

        self.assertEqual(result["state"], "confirmed")
        self.assertEqual(result["confirmations"], 3)

    def test_bnb_proof_of_reserves_qualifies_usdt_asset_symbol(self):
        address = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        db_context = MagicMock()
        db_conn = MagicMock()
        db_context.__enter__.return_value = db_conn
        db_conn.execute.return_value.fetchall.return_value = [("USDT", contract, 6)]

        def fake_rpc(_url, method, _params):
            if method == "eth_chainId":
                return hex(56)
            if method == "eth_getBalance":
                return hex(2 * 10**18)
            if method == "eth_blockNumber":
                return hex(100)
            if method == "eth_getCode":
                return "0x6000"
            raise AssertionError("Unexpected RPC method: " + method)

        with (
            patch.object(main, "configured_addresses", return_value=[
                {"network": "bnb", "address": address, "label": "primary"},
            ]),
            patch.object(main, "BSC_RPC_URL", "https://bnb.example"),
            patch.object(main, "db", return_value=db_context),
            patch.object(main, "rpc_call", side_effect=fake_rpc),
            patch.object(main, "verified_erc20_decimals", return_value=18),
            patch.object(main, "erc20_balance", return_value=12.5),
        ):
            result = main.wallet_proof_of_reserves({"wallet_id": "wallet_test"})

        self.assertEqual(
            [item["asset"] for item in result["reserves"]],
            ["BNB", "USDT-BNB"],
        )
        self.assertEqual(result["reserves"][1]["balance"], 12.5)

    def test_bnb_usdt_settlement_uses_bnb_contract(self):
        tx_hash = "0x" + "a" * 64
        wallet = "0x" + "1" * 40
        destination = "0x" + "2" * 40
        contract = "0x" + "3" * 40
        tx = {"from": wallet, "to": contract, "value": "0x0"}
        receipt = {
            "status": "0x1", "blockNumber": "0x64", "blockHash": "0xabc",
            "logs": [{
                "address": contract,
                "topics": [
                    main.ERC20_TRANSFER_TOPIC,
                    "0x" + "0" * 24 + wallet[2:],
                    "0x" + "0" * 24 + destination[2:],
                ],
                "data": hex(1_000_000),
            }],
        }

        def fake_rpc(_url, method, _params):
            if method == "eth_getTransactionByHash":
                return tx
            if method == "eth_getTransactionReceipt":
                return receipt
            if method == "eth_blockNumber":
                return "0x66"
            if method == "eth_getBlockByNumber":
                return {"hash": "0xabc"}
            raise AssertionError("Unexpected RPC method: " + method)

        with patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "USDT_BSC_CONTRACT", contract), \
             patch.object(main, "require_bnb_rpc", return_value=56), \
             patch.object(main, "erc20_decimals", return_value=6), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            result = main.verify_evm_settlement(
                tx_hash, "USDT-BNB", "bnb", destination, Decimal("1"), wallet
            )

        self.assertEqual(result["state"], "confirmed")
        self.assertEqual(result["confirmations"], 3)

    def test_ethereum_usdt_reconciliation_uses_canonical_contract_and_live_decimals(self):
        wallet = "0x" + "1" * 40
        contract = main.ETHEREUM_USDT_MAINNET_CONTRACT
        conn = Mock()
        user = {"wallet_id": "wallet_test"}

        with (
            patch.object(main, "ETH_RPC_URL", "https://ethereum.example"),
            patch.object(main, "USDT_ETH_CONTRACT", ""),
            patch.object(main, "require_ethereum_mainnet_rpc", return_value=1) as chain_check,
            patch.object(main, "verified_erc20_decimals", return_value=6) as decimals_check,
            patch.object(main, "erc20_balance", return_value=1.25) as balance_check,
        ):
            main.reconcile_settled_asset(conn, user, "USDT", "ethereum", wallet)

        chain_check.assert_called_once_with("https://ethereum.example")
        decimals_check.assert_called_once_with(
            "https://ethereum.example", contract, "ethereum", chain_checked=True
        )
        balance_check.assert_called_once_with("https://ethereum.example", contract, wallet, 6)
        conn.execute.assert_called_once_with(
            "UPDATE assets SET balance=%s WHERE wallet_id=%s AND symbol=%s",
            (1.25, "wallet_test", "USDT"),
        )

    def test_ethereum_usdt_reconciliation_does_not_write_balance_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        conn = Mock()
        user = {"wallet_id": "wallet_test"}

        with (
            patch.object(main, "ETH_RPC_URL", "https://ethereum.example"),
            patch.object(main, "USDT_ETH_CONTRACT", ""),
            patch.object(main, "require_ethereum_mainnet_rpc", side_effect=ValueError("wrong chain")) as chain_check,
            patch.object(main, "verified_erc20_decimals") as decimals_check,
            patch.object(main, "erc20_balance") as balance_check,
        ):
            main.reconcile_settled_asset(conn, user, "USDT", "ethereum", wallet)

        chain_check.assert_called_once_with("https://ethereum.example")
        decimals_check.assert_not_called()
        balance_check.assert_not_called()
        conn.execute.assert_not_called()

    def test_bnb_usdt_reconciliation_updates_the_network_qualified_asset(self):
        wallet = "0x" + "1" * 40
        contract = "0x" + "3" * 40
        conn = Mock()
        user = {"wallet_id": "wallet_test"}

        with (
            patch.object(main, "wallet_network_address", return_value=wallet),
            patch.object(main, "BSC_RPC_URL", "https://bnb.example"),
            patch.object(main, "USDT_BSC_CONTRACT", contract),
            patch.object(main, "require_bnb_rpc", return_value=56),
            patch.object(main, "verified_erc20_decimals", return_value=18),
            patch.object(main, "erc20_balance", return_value=12.5),
        ):
            main.reconcile_settled_asset(conn, user, "USDT-BNB", "bnb", wallet)

        conn.execute.assert_called_once()
        self.assertIn("symbol=%s", conn.execute.call_args.args[0])
        self.assertEqual(conn.execute.call_args.args[1], (12.5, "wallet_test", "USDT-BNB"))

    def test_ethereum_usdt_token_history_checks_mainnet_and_contract_decimals(self):
        wallet = "0x" + "1" * 40
        contract = main.ETHEREUM_USDT_MAINNET_CONTRACT
        user = {"wallet_id": "wallet_test"}
        with (
            patch.object(main, "wallet_owns_network_address", return_value=True),
            patch.object(main, "require_ethereum_mainnet_rpc", return_value=1) as chain_check,
            patch.object(main, "verified_erc20_decimals", return_value=6) as decimals_check,
            patch.object(main, "evm_block_number", return_value=None),
        ):
            imported, warning = main.sync_evm_token_transactions(
                user, "https://ethereum.example", "ethereum", contract, "USDT",
                decimals=18, wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertEqual(warning, "latest block unavailable")
        chain_check.assert_called_once_with("https://ethereum.example")
        decimals_check.assert_called_once_with(
            "https://ethereum.example", contract, "ethereum", chain_checked=True
        )

    def test_ethereum_token_history_stops_before_log_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(56)
            raise AssertionError("Ethereum token logs must not be queried on BNB Chain")

        with patch.object(main, "wallet_owns_network_address", return_value=True), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_token_transactions(
                {"wallet_id": "wallet_test"}, "https://rpc.example", "ethereum",
                main.ETHEREUM_USDT_MAINNET_CONTRACT, "USDT", wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

    def test_bnb_token_history_uses_contract_decimals_not_registry_default(self):
        wallet = "0x" + "1" * 40
        contract = "0x" + "3" * 40
        user = {"wallet_id": "wallet_test"}
        with (
            patch.object(main, "wallet_owns_network_address", return_value=True),
            patch.object(main, "require_bnb_rpc", return_value=56),
            patch.object(main, "erc20_decimals", return_value=18) as decimals_reader,
            patch.object(main, "evm_block_number", return_value=None),
        ):
            imported, warning = main.sync_evm_token_transactions(
                user, "https://bnb.example", "bnb", contract, "USDT-BNB",
                decimals=6, wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertEqual(warning, "latest block unavailable")
        decimals_reader.assert_called_once_with("https://bnb.example", contract)

    def test_verified_bnb_token_decimals_reject_wrong_chain(self):
        with (
            patch.object(main, "evm_chain_id", return_value=1),
            patch.object(main, "erc20_decimals") as decimals_reader,
        ):
            with self.assertRaisesRegex(ValueError, "chain ID 56"):
                main.verified_erc20_decimals("https://rpc.example", "0x" + "3" * 40, "bnb")
        decimals_reader.assert_not_called()

    def test_bnb_rpc_requires_chain_id_56(self):
        with patch.object(main, "evm_chain_id", return_value=56):
            self.assertEqual(main.require_bnb_rpc("https://bsc.example"), 56)
        with patch.object(main, "evm_chain_id", return_value=1):
            with self.assertRaisesRegex(ValueError, "chain ID 56"):
                main.require_bnb_rpc("https://bsc.example")

    def test_ethereum_rpc_falls_back_when_primary_provider_fails(self):
        class Response:
            def raise_for_status(self):
                return None
            def json(self):
                return {"jsonrpc": "2.0", "id": 1, "result": "0x1"}

        with patch.object(main, "ETH_RPC_URL", "https://primary.example"), \
             patch.object(main, "ETH_PUBLIC_RPC_URL", "https://ethereum-rpc.publicnode.com"), \
             patch.object(main.httpx, "post", side_effect=[main.httpx.ConnectError("offline"), Response()]) as post:
            self.assertEqual(main.rpc_call(main.ETH_RPC_URL, "eth_chainId", []), "0x1")
            self.assertEqual(post.call_count, 2)
            self.assertEqual(post.call_args_list[1].args[0], "https://ethereum-rpc.publicnode.com")

    def test_sepolia_rpc_requires_expected_chain_id(self):
        with patch.object(main, "rpc_call", return_value=hex(11155111)):
            main.require_sepolia_rpc("https://rpc.example")

    def test_sepolia_address_inspection_stops_before_balance_on_wrong_chain(self):
        address = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Balance must not be read from the wrong chain")

        with patch.object(main, "rpc_call", side_effect=fake_rpc):
            with self.assertRaises(main.HTTPException) as caught:
                main._inspect_evm_address(address, "sepolia", "https://rpc.example")
        self.assertEqual(caught.exception.status_code, 503)
        self.assertIn("balance lookup failed", caught.exception.detail)
        self.assertEqual(calls, ["eth_chainId"])

    def test_sepolia_rpc_rejects_mainnet_chain_id(self):
        with patch.object(main, "rpc_call", return_value=hex(1)):
            with self.assertRaisesRegex(ValueError, "returned chain ID 1, expected 11155111"):
                main.require_sepolia_rpc("https://rpc.example")

    def test_sepolia_rpc_rejects_missing_chain_id(self):
        with patch.object(main, "rpc_call", return_value=None):
            with self.assertRaisesRegex(ValueError, "did not return a chain ID"):
                main.require_sepolia_rpc("https://rpc.example")

    def test_normalize_wallet_network_never_aliases_solana_to_devnet_or_generic_mainnet_to_ethereum(self):
        self.assertEqual(main.normalize_wallet_network("solana"), "solana_mainnet")
        self.assertEqual(main.normalize_wallet_network("solana-mainnet"), "solana_mainnet")
        self.assertEqual(main.normalize_wallet_network("mainnet-beta"), "solana_mainnet")
        self.assertEqual(main.normalize_wallet_network("solana-devnet"), "solana_devnet")
        self.assertEqual(main.normalize_wallet_network("mainnet"), "mainnet")
        self.assertEqual(main.normalize_wallet_network("Ethereum Mainnet"), "ethereum")

    def test_solana_rpc_cluster_guard_rejects_devnet_for_production(self):
        with patch.object(main, "rpc_call", return_value=main.SOLANA_MAINNET_GENESIS_HASH):
            main.require_solana_rpc_cluster(
                "https://rpc.example", main.SOLANA_MAINNET_GENESIS_HASH, "Solana Mainnet"
            )
        with patch.object(main, "rpc_call", return_value=main.SOLANA_DEVNET_GENESIS_HASH):
            with self.assertRaisesRegex(ValueError, "unexpected Solana cluster genesis hash"):
                main.require_solana_rpc_cluster(
                    "https://rpc.example", main.SOLANA_MAINNET_GENESIS_HASH, "Solana Mainnet"
                )

    def test_solana_mainnet_reserves_use_mainnet_rpc_and_are_not_testnet_evidence(self):
        address = "7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN"

        def fake_rpc(_url, method, _params):
            if method == "getGenesisHash":
                return main.SOLANA_MAINNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 2_000_000_000}
            if method == "getSlot":
                return 987654
            raise AssertionError("Unexpected RPC method: " + method)

        with (
            patch.object(main, "configured_addresses", return_value=[
                {"network": "solana_mainnet", "address": address, "label": "mainnet wallet"},
            ]),
            patch.object(main, "rpc_call", side_effect=fake_rpc),
        ):
            result = main.wallet_proof_of_reserves({"wallet_id": "wallet_test"})

        self.assertEqual(result["reserves"][0]["network"], "solana_mainnet")
        self.assertEqual(result["reserves"][0]["asset"], "SOL")
        self.assertEqual(result["reserves"][0]["balance"], 2.0)
        self.assertEqual(result["reserves"][0]["block_number"], 987654)
        self.assertEqual(result["testnet_assets"], [])
        self.assertEqual(result["token_supplies"], [])

    def test_sepolia_token_sync_skips_logs_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Token logs must not be queried on the wrong chain")

        user = {"wallet_id": "wallet_test"}
        with patch.object(main, "configured_addresses", return_value=[
            {"network": "sepolia", "address": wallet, "label": "testnet", "ownership_verified": True}
        ]), patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_token_transactions(
                user, "https://rpc.example", "sepolia", contract, "BALMZ-SEP",
                decimals=18, wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

    def test_sepolia_address_balance_uses_chain_rpc(self):
        address = "0x" + "1" * 40

        def fake_rpc(_url, method, _params):
            if method == "eth_chainId":
                return hex(11155111)
            if method == "eth_getBalance":
                return hex(10**18)
            if method == "eth_blockNumber":
                return "0x123"
            raise AssertionError("Unexpected RPC method: " + method)

        with patch.object(main, "rpc_call", side_effect=fake_rpc):
            result = main._inspect_evm_address(address, "sepolia", "https://rpc.example")
        self.assertEqual(result["on_chain_balance"], 1.0)
        self.assertEqual(result["block_number"], 0x123)
        self.assertEqual(result["native_symbol"], "ETH-SEP")
        self.assertIn("testnet", result["balance_basis"])

    def test_evm_settlement_waits_for_confirmation_threshold(self):
        tx_hash = "0x" + "a" * 64
        wallet = "0x" + "1" * 40
        destination = "0x" + "2" * 40
        tx = {"from": wallet, "to": destination, "value": hex(10**18)}
        receipt = {"status": "0x1", "blockNumber": "0x64", "blockHash": "0xabc", "logs": []}

        def fake_rpc(_url, method, _params):
            if method == "eth_chainId":
                return "0x1"
            if method == "eth_getTransactionByHash":
                return tx
            if method == "eth_getTransactionReceipt":
                return receipt
            if method == "eth_blockNumber":
                return "0x65"
            if method == "eth_getBlockByNumber":
                return {"hash": "0xabc"}
            raise AssertionError("Unexpected RPC method: " + method)

        with patch.object(main, "ETH_RPC_URL", "https://rpc.example"), patch.object(main, "rpc_call", side_effect=fake_rpc), patch.dict(os.environ, {"WORLD_WALLET_EVM_CONFIRMATIONS": "3"}):
            result = main.verify_evm_settlement(tx_hash, "ETH", "ethereum", destination, Decimal("1"), wallet)
        self.assertEqual(result["state"], "pending")
        self.assertEqual(result["confirmations"], 2)

    def test_evm_settlement_waits_when_receipt_block_was_reorged(self):
        tx_hash = "0x" + "b" * 64
        wallet = "0x" + "1" * 40
        destination = "0x" + "2" * 40
        tx = {"from": wallet, "to": destination, "value": hex(10**18)}
        receipt = {"status": "0x1", "blockNumber": "0x64", "blockHash": "0xold", "logs": []}

        def fake_rpc(_url, method, _params):
            if method == "eth_chainId":
                return "0x1"
            if method == "eth_getTransactionByHash":
                return tx
            if method == "eth_getTransactionReceipt":
                return receipt
            if method == "eth_blockNumber":
                return "0x70"
            if method == "eth_getBlockByNumber":
                return {"hash": "0xnew"}
            raise AssertionError("Unexpected RPC method: " + method)

        with patch.object(main, "ETH_RPC_URL", "https://rpc.example"), patch.object(main, "rpc_call", side_effect=fake_rpc):
            result = main.verify_evm_settlement(tx_hash, "ETH", "ethereum", destination, Decimal("1"), wallet)
        self.assertEqual(result["state"], "pending")
        self.assertEqual(result["confirmations"], 0)


    def test_evm_sync_rejects_address_not_saved_to_active_wallet(self):
        user = {"wallet_id": "wallet_test"}
        foreign_address = "0x" + "3" * 40
        with patch.object(main, "configured_addresses", return_value=[
            {"network": "ethereum", "address": "0x" + "1" * 40, "label": "primary"}
        ]), patch.object(main, "rpc_call") as rpc:
            imported, warning = main.sync_evm_native_transactions(
                user, "https://rpc.example", "ethereum", wallet_address=foreign_address
            )
        self.assertEqual(imported, [])
        self.assertIn("not saved to the active wallet", warning)
        rpc.assert_not_called()

    def test_evm_sync_does_not_accept_address_from_another_network(self):
        user = {"wallet_id": "wallet_test"}
        address = "0x" + "1" * 40
        with patch.object(main, "configured_addresses", return_value=[
            {"network": "sepolia", "address": address, "label": "testnet"}
        ]), patch.object(main, "rpc_call") as rpc:
            imported, warning = main.sync_evm_native_transactions(
                user, "https://rpc.example", "ethereum", wallet_address=address
            )
        self.assertEqual(imported, [])
        self.assertIn("not saved to the active wallet", warning)
        rpc.assert_not_called()

    def test_sepolia_native_sync_stops_before_block_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Native transaction blocks must not be read from the wrong chain")

        user = {"wallet_id": "wallet_test"}
        with patch.object(main, "configured_addresses", return_value=[
            {"network": "sepolia", "address": wallet, "label": "testnet", "ownership_verified": True}
        ]), patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_native_transactions(
                user, "https://rpc.example", "sepolia", wallet_address=wallet
            )

        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])


    def test_wallet_sync_includes_sepolia_native_and_balmz_history(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        sepolia_address = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        with patch.object(main, "db") as mocked_db, \
             patch.object(main, "configured_addresses", return_value=[{"network": "sepolia", "address": sepolia_address, "label": "testnet", "ownership_verified": True}]), \
             patch.object(main, "wallet_network_address", side_effect=lambda _user, network: sepolia_address if network == "sepolia" else None), \
             patch.object(main, "SEPOLIA_RPC_URL", "https://sepolia.example"), \
             patch.object(main, "BALMZ_SEPOLIA_CONTRACT", contract), \
             patch.object(main, "ETH_RPC_URL", ""), \
             patch.object(main, "BSC_RPC_URL", ""), \
             patch.object(main, "sync_bitcoin_transactions", return_value=[]), \
             patch.object(main, "sync_evm_native_transactions", return_value=([], None)) as native_sync, \
             patch.object(main, "sync_evm_token_transactions", return_value=([], None)) as token_sync, \
             patch.object(main, "wallet_snapshot", return_value=([], [], {})), \
             patch.object(main, "_network_sync_status", return_value={}):
            conn = mocked_db.return_value.__enter__.return_value
            conn.execute.return_value.fetchall.return_value = []
            result = main.sync_wallet(user)

        native_sync.assert_called_once_with(user, "https://sepolia.example", "sepolia", sepolia_address)
        token_sync.assert_called_once_with(
            user, "https://sepolia.example", "sepolia", contract, "BALMZ-SEP",
            wallet_address=sepolia_address, decimals=18,
        )
        self.assertIn("evm_transactions", result)


    def test_refresh_does_not_claim_transaction_sync_succeeded_with_warnings(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        with patch.object(main, "_sync_wallet_impl", return_value={"updates": [], "warnings": []}), \
             patch.object(main, "sync_transactions", return_value={"imported": [], "warnings": ["Ethereum RPC unavailable"]}), \
             patch.object(main, "refresh_prices", return_value={"source": "test"}), \
             patch.object(main, "wallet_snapshot", return_value=([], [], {})), \
             patch.object(main, "_network_sync_status", return_value={}):
            result = main.refresh_wallet(user)

        self.assertEqual(result["status"], "refreshed_with_warnings")
        self.assertIsNone(result["last_transaction_sync_at"])
        self.assertIn("Ethereum RPC unavailable", result["warnings"])

    def test_refresh_reports_transaction_sync_time_after_clean_sync(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        with patch.object(main, "_sync_wallet_impl", return_value={"updates": [], "warnings": []}), \
             patch.object(main, "sync_transactions", return_value={"imported": [], "warnings": []}), \
             patch.object(main, "refresh_prices", return_value={"source": "test"}), \
             patch.object(main, "wallet_snapshot", return_value=([], [], {})), \
             patch.object(main, "_network_sync_status", return_value={}):
            result = main.refresh_wallet(user)

        self.assertEqual(result["status"], "refreshed")
        self.assertIsNotNone(result["last_transaction_sync_at"])


    def test_token_asset_symbol_keeps_bnb_usdt_separate(self):
        # The same ERC-20 symbol on two chains must not be merged into one balance.
        self.assertEqual(main.wallet_asset_symbol("USDT", "ethereum"), "USDT")
        self.assertEqual(main.wallet_asset_symbol("USDT", "bnb"), "USDT-BNB")
        self.assertEqual(main.wallet_asset_symbol("BALMZ-SEP", "sepolia"), "BALMZ-SEP")



    def test_configured_addresses_never_inject_service_fallback_addresses(self):
        saved = [("sepolia", "0x" + "1" * 40, "Sepolia testnet")]
        class FakeCursor:
            def __init__(self, rows):
                self.rows = rows
            def fetchall(self):
                return self.rows
        class FakeConnection:
            def __init__(self):
                self.calls = []
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def execute(self, query, params):
                self.calls.append((query, params))
                return FakeCursor(saved)
        fake_conn = FakeConnection()
        with patch.object(main, "db", return_value=fake_conn):
            with patch.object(main, "EVM_WALLET_ADDRESS", "0x" + "2" * 40):
                with patch.object(main, "BTC_ADDRESS", "bc1q" + "a" * 38):
                    result = main.configured_addresses({"wallet_id": "wallet_test"})
        self.assertEqual(result, [{"network": "sepolia", "address": saved[0][1], "label": "Sepolia testnet"}])
        self.assertEqual(len(fake_conn.calls), 1)
        self.assertNotIn("INSERT", fake_conn.calls[0][0].upper())


    def test_signing_config_is_external_signer_and_never_exposes_secret_material(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        with patch.object(main, "wallet_network_address", side_effect=lambda _user, network: {
            "ethereum": "0x" + "1" * 40,
            "bnb": "0x" + "2" * 40,
            "bitcoin": None,
        }.get(network)), \
             patch.object(main, "ETH_RPC_URL", ""), \
             patch.object(main, "BSC_RPC_URL", ""), \
             patch.object(main, "USDT_ETH_CONTRACT", ""), \
             patch.object(main, "USDT_BSC_CONTRACT", ""), \
             patch.object(main, "BALMZ_ETH_CONTRACT", ""):
            result = main.wallet_signing_config(user)

        self.assertEqual(result["mode"], "external_signer")
        self.assertEqual(result["broadcast_policy"], "user_signed_only")
        self.assertEqual(result["networks"]["ethereum"]["wallet_address"], None)
        self.assertEqual(result["networks"]["bnb"]["wallet_address"], None)
        serialized = str(result).lower()
        for forbidden in ("private_key", "privatekey", "seed_phrase", "mnemonic", "secret_key"):
            self.assertNotIn(forbidden, serialized)


    def test_polygon_is_rejected_by_send_and_withdraw_api_before_any_reservation(self):
        from decimal import Decimal
        from fastapi import HTTPException

        user = {"id": "user_test", "wallet_id": "wallet_test"}
        destination = "0x" + "2" * 40
        for asset in ("POL", "ETH", "USDT"):
            with self.subTest(action="send", asset=asset):
                request = main.TransferRequest(
                    idempotency_key="polygon_send_" + asset.lower(),
                    asset=asset,
                    amount=Decimal("1"),
                    recipient=destination,
                    network="polygon",
                )
                with patch.object(main, "db") as database:
                    with self.assertRaises(HTTPException) as caught:
                        main.transfer(request, user)
                self.assertEqual(caught.exception.status_code, 400)
                self.assertIn("not supported on the polygon network", caught.exception.detail)
                database.assert_not_called()

            with self.subTest(action="withdraw", asset=asset):
                request = main.WithdrawalRequest(
                    idempotency_key="polygon_withdraw_" + asset.lower(),
                    asset=asset,
                    amount=Decimal("1"),
                    destination=destination,
                    network="polygon",
                )
                with patch.object(main, "db") as database:
                    with self.assertRaises(HTTPException) as caught:
                        main.withdrawal(request, user)
                self.assertEqual(caught.exception.status_code, 400)
                self.assertIn("not supported on the polygon network", caught.exception.detail)
                database.assert_not_called()

    def test_transfer_and_withdrawal_routes_do_not_claim_to_broadcast(self):
        transfer_route = next(
            route for route in main.app.routes
            if getattr(route, "path", None) == "/api/v1/transfers"
            and "POST" in (getattr(route, "methods", set()) or set())
        )
        withdrawal_route = next(
            route for route in main.app.routes
            if getattr(route, "path", None) == "/api/v1/withdrawals"
            and "POST" in (getattr(route, "methods", set()) or set())
        )
        self.assertIs(transfer_route.endpoint, main.transfer)
        self.assertIs(withdrawal_route.endpoint, main.withdrawal)


    def test_signing_config_keeps_sepolia_separate_with_correct_chain_id(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        sepolia_address = "0x" + "1" * 40
        sepolia_contract = "0x" + "2" * 40
        with patch.object(main, "wallet_network_address", side_effect=lambda _user, network: {
            "ethereum": "0x" + "3" * 40,
            "bnb": "0x" + "4" * 40,
            "bitcoin": None,
            "sepolia": sepolia_address,
        }.get(network)), \
             patch.object(main, "ETH_RPC_URL", ""), \
             patch.object(main, "BSC_RPC_URL", ""), \
             patch.object(main, "SEPOLIA_RPC_URL", "https://sepolia.example"), \
             patch.object(main, "BALMZ_SEPOLIA_CONTRACT", sepolia_contract), \
             patch.object(main, "USDT_ETH_CONTRACT", ""), \
             patch.object(main, "USDT_BSC_CONTRACT", ""), \
             patch.object(main, "BALMZ_ETH_CONTRACT", ""):
            result = main.wallet_signing_config(user)

        sepolia = result["networks"]["sepolia"]
        self.assertEqual(sepolia["chain_id"], "0xaa36a7")
        self.assertEqual(sepolia["wallet_address"], sepolia_address)
        self.assertEqual(sepolia["balmz_contract"], sepolia_contract)
        self.assertEqual(sepolia["balmz_decimals"], 18)
        self.assertEqual(sepolia["network_type"], "testnet")
        self.assertEqual(result["networks"]["ethereum"]["chain_id"], "0x1")
        self.assertFalse(result["networks"]["bnb"]["rpc_verified"])
        self.assertIsNone(result["networks"]["bnb"]["chain_id"])
        self.assertIsNone(result["networks"]["bnb"]["wallet_address"])
        self.assertIsNone(result["networks"]["bnb"]["usdt_contract"])


    def test_wallet_sync_does_not_timestamp_transaction_history_with_warnings(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        sepolia_address = "0x" + "1" * 40
        with patch.object(main, "db") as mocked_db, \
             patch.object(main, "wallet_network_address", side_effect=lambda _user, network: sepolia_address if network == "sepolia" else None), \
             patch.object(main, "SEPOLIA_RPC_URL", "https://sepolia.example"), \
             patch.object(main, "BALMZ_SEPOLIA_CONTRACT", ""), \
             patch.object(main, "ETH_RPC_URL", ""), \
             patch.object(main, "BSC_RPC_URL", ""), \
             patch.object(main, "sync_bitcoin_transactions", return_value=[]), \
             patch.object(main, "sync_evm_native_transactions", return_value=([], "Sepolia RPC unavailable")), \
             patch.object(main, "wallet_snapshot", return_value=([], [], {})), \
             patch.object(main, "_network_sync_status", return_value={}):
            conn = mocked_db.return_value.__enter__.return_value
            conn.execute.return_value.fetchall.return_value = []
            result = main.sync_wallet(user)

        self.assertEqual(result["status"], "synced_with_warnings")
        self.assertIn("Sepolia RPC unavailable", result["warnings"])
        self.assertIsNone(result["last_transaction_sync_at"])


    def test_system_status_uses_active_wallet_and_does_not_claim_api_broadcast(self):
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        with patch.object(main, "wallet_network_address", side_effect=lambda _user, network: {
            "bitcoin": None,
            "ethereum": None,
            "bnb": "0x" + "1" * 40,
            "sepolia": "0x" + "2" * 40,
        }.get(network)), \
             patch.object(main, "DATABASE_URL", "postgresql://configured"), \
             patch.object(main, "NEON_JWKS_CLIENT", object()), \
             patch.object(main, "BTC_ADDRESS", "bc1q" + "a" * 38), \
             patch.object(main, "EVM_WALLET_ADDRESS", "0x" + "3" * 40), \
             patch.object(main, "ETH_RPC_URL", "https://eth.example"), \
             patch.object(main, "BSC_RPC_URL", "https://bnb.example"), \
             patch.object(main, "SEPOLIA_RPC_URL", "https://sepolia.example"), \
             patch.object(main, "COINGECKO_API_BASE_URL", "https://api.coingecko.com/api/v3"):
            result = main.system_status(user)

        self.assertFalse(result["bitcoin"])
        self.assertFalse(result["ethereum"])
        self.assertTrue(result["bnb"])
        self.assertTrue(result["sepolia"])
        self.assertFalse(result["transaction_broadcast"])
        self.assertEqual(result["transaction_broadcast_mode"], "external_wallet_signed_by_client")


    def test_custom_cors_origins_keep_production_frontend_allowed(self):
        origins = main._build_trusted_origins("https://admin.example")
        self.assertIn("https://admin.example", origins)
        self.assertIn("https://world-wallet-ai-frontend.onrender.com", origins)

    def test_neon_auth_repairs_existing_user_without_wallet(self):
        fake_key = type("FakeSigningKey", (), {"key": object(), "algorithm_name": "RS256"})()
        healed_user = {"id": "user-1", "email": "user@example.com", "wallet_id": "wallet-repaired"}
        with (
            patch.object(main, "NEON_JWKS_CLIENT") as jwks,
            patch.object(main, "NEON_AUTH_BASE_URL", ""),
            patch.object(main.jwt, "get_unverified_header", return_value={"alg": "RS256", "kid": "test-key"}),
            patch.object(main.jwt, "decode", return_value={
                "sub": "subject-1", "email": "user@example.com", "name": "Wallet Owner", "exp": 9999999999
            }),
            patch.object(main, "get_user", return_value={"id": "user-1", "email": "user@example.com", "wallet_id": None}),
            patch.object(main, "provision_identity", return_value=healed_user) as provision,
        ):
            jwks.get_signing_key_from_jwt.return_value = fake_key
            result = main.neon_auth_user("test.jwt")

        provision.assert_called_once_with("user@example.com", name="Wallet Owner", google_subject="subject-1")
        self.assertEqual(result["wallet_id"], "wallet-repaired")

    def test_neon_jwt_decode_requires_expiry_subject_and_email(self):
        fake_key = type("FakeSigningKey", (), {"key": object(), "algorithm_name": "RS256"})()
        with patch.object(main, "NEON_JWKS_CLIENT") as jwks, \
             patch.object(main.jwt, "get_unverified_header", return_value={"alg": "RS256", "kid": "test-key"}), \
             patch.object(main.jwt, "decode", return_value={"sub": "subject-1", "email": "user@example.com", "exp": 9999999999}) as decode, \
             patch.object(main, "get_user", return_value={"id": "user-1", "email": "user@example.com", "wallet_id": "wallet-1"}):
            jwks.get_signing_key_from_jwt.return_value = fake_key
            with patch.object(main, "db") as mocked_db:
                mocked_db.return_value.__enter__.return_value.execute.return_value = None
                main.neon_auth_user("test.jwt")

        self.assertEqual(decode.call_args.kwargs["options"]["require"], ["exp", "sub", "email"])

    def test_solana_devnet_proof_includes_wallet_holdings_and_live_mint_supply(self):
        address = "7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN"
        mint = main.BALMZ_SOLANA_DEVNET_MINT

        def fake_rpc(_url, method, _params):
            if method == "getGenesisHash":
                return main.SOLANA_DEVNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 5_000_000_000}
            if method == "getTokenSupply":
                return {"value": {
                    "amount": "1000000000000000000",
                    "decimals": 9,
                    "uiAmountString": "1000000000",
                }}
            raise AssertionError("Unexpected RPC method: " + method)

        with (
            patch.object(main, "configured_addresses", return_value=[
                {"network": "solana_devnet", "address": address, "label": "BALMZ wallet"},
            ]),
            patch.object(main, "rpc_call", side_effect=fake_rpc),
            patch.object(main, "solana_spl_token_balance", return_value=321.5),
        ):
            result = main.wallet_proof_of_reserves({"wallet_id": "wallet_test"})

        self.assertEqual(result["reserves"], [])
        self.assertEqual(result["testnet_assets"][0]["asset"], "SOL-DEVNET")
        balmz = next(item for item in result["testnet_assets"] if item["asset"] == "BALMZ-SOL-DEVNET")
        self.assertEqual(balmz["balance"], 321.5)
        supply = result["token_supplies"][0]
        self.assertEqual(supply["mint_address"], mint)
        self.assertEqual(supply["total_supply"], 1_000_000_000)
        self.assertEqual(supply["raw_amount"], "1000000000000000000")
        self.assertFalse(result["audited"])
        self.assertFalse(result["liabilities_included"])

if __name__ == "__main__":
    unittest.main()

    def test_sepolia_native_sync_stops_before_block_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Sepolia blocks must not be queried on the wrong chain")

        user = {"wallet_id": "wallet_test"}
        with patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_native_transactions(
                user, "https://rpc.example", "sepolia", wallet_address=wallet,
            )
        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])


class WalletValuationSummaryTests(unittest.TestCase):
    def test_partial_valuation_preserves_known_values_and_names_unpriced_assets(self):
        assets = [
            {
                "symbol": "ETH", "balance": 1.5, "actual_balance": 1.5,
                "reserved_balance": 0, "price_usd": 2000, "price_available": True,
                "value_usd": 3000, "actual_value_usd": 3000,
            },
            {
                "symbol": "BALMZ", "balance": 10, "actual_balance": 10,
                "reserved_balance": 0, "price_usd": 0, "price_available": False,
                "value_usd": None, "actual_value_usd": None,
            },
        ]
        transactions = [
            {"type": "received", "asset": "ETH", "amount": 1.0},
            {"type": "received", "asset": "BALMZ", "amount": 2.0},
            {"type": "sent", "asset": "ETH", "amount": 0.25},
            {"type": "withdrawal", "asset": "BALMZ", "amount": 1.0},
        ]

        summary = main.wallet_valuation_summary(assets, transactions)

        self.assertFalse(summary["valuation_complete"])
        self.assertIsNone(summary["available_balance_usd"])
        self.assertEqual(summary["partial_available_balance_usd"], 3000)
        self.assertEqual(summary["unpriced_assets"], ["BALMZ"])
        self.assertEqual(summary["partial_total_received_usd"], 2000)
        self.assertIsNone(summary["total_received_usd"])
        self.assertEqual(summary["unpriced_received_assets"], ["BALMZ"])
        self.assertEqual(summary["received_transaction_count"], 2)
        self.assertEqual(summary["partial_total_sent_usd"], 500)
        self.assertIsNone(summary["total_sent_usd"])
        self.assertEqual(summary["unpriced_sent_assets"], ["BALMZ"])
        self.assertEqual(summary["sent_transaction_count"], 2)
        self.assertTrue(summary["reserved_valuation_complete"])
        self.assertEqual(summary["reserved_balance_usd"], 0)
        self.assertEqual(summary["valuation_basis"], "current_verified_market_quotes")

    def test_testnet_asset_rows_never_enter_mainnet_portfolio_valuation(self):
        assets = [
            {
                "symbol": "ETH", "network": "ethereum",
                "balance": 1.0, "actual_balance": 1.0, "reserved_balance": 0,
                "price_usd": 2000, "price_available": True,
                "value_usd": 2000, "actual_value_usd": 2000,
            },
            {
                "symbol": "BALMZ", "network": "ethereum",
                "balance": 10, "actual_balance": 10, "reserved_balance": 0,
                "price_usd": 0, "price_available": False,
                "value_usd": None, "actual_value_usd": None,
            },
            {
                "symbol": "BALMZ", "network": "sepolia",
                "balance": 500, "actual_balance": 500, "reserved_balance": 0,
                "price_usd": 99, "price_available": True,
                "value_usd": 49500, "actual_value_usd": 49500,
            },
            {
                "symbol": "BALMZ-SOL-DEVNET", "network": "solana_devnet",
                "balance": 1000, "actual_balance": 1000, "reserved_balance": 0,
                "price_usd": 99, "price_available": True,
                "value_usd": 99000, "actual_value_usd": 99000,
            },
        ]

        summary = main.wallet_valuation_summary(assets, [])

        self.assertEqual(summary["partial_available_balance_usd"], 2000)
        self.assertIsNone(summary["available_balance_usd"])
        self.assertEqual(summary["unpriced_assets"], ["BALMZ"])

    def test_explicitly_unclassified_positive_balance_is_not_assumed_mainnet(self):
        assets = [
            {
                "symbol": "ETH", "network": "ethereum",
                "balance": 1.0, "actual_balance": 1.0, "reserved_balance": 0,
                "price_usd": 2000, "price_available": True,
                "value_usd": 2000, "actual_value_usd": 2000,
            },
            {
                "symbol": "SOL", "network": None,
                "balance": 3.0, "actual_balance": 3.0, "reserved_balance": 0,
                "price_usd": 150, "price_available": True,
                "value_usd": 450, "actual_value_usd": 450,
            },
        ]

        summary = main.wallet_valuation_summary(assets, [])

        self.assertEqual(summary["partial_available_balance_usd"], 2000)
        self.assertIsNone(summary["available_balance_usd"])
        self.assertFalse(summary["valuation_complete"])
        self.assertEqual(summary["unclassified_assets"], ["SOL"])
        self.assertEqual(summary["unpriced_assets"], ["SOL (network attribution pending)"])

    def test_empty_wallet_returns_real_zero_when_nothing_is_unpriced(self):
        summary = main.wallet_valuation_summary([], [])

        self.assertTrue(summary["valuation_complete"])
        self.assertEqual(summary["available_balance_usd"], 0)
        self.assertEqual(summary["partial_available_balance_usd"], 0)
        self.assertEqual(summary["total_received_usd"], 0)
        self.assertEqual(summary["received_transaction_count"], 0)
        self.assertEqual(summary["total_sent_usd"], 0)
        self.assertEqual(summary["sent_transaction_count"], 0)


    def test_frontend_preserves_broadcast_hash_when_settlement_verification_fails(self):
        feature_page = (
            Path(__file__).resolve().parents[3]
            / "apps" / "web" / "src" / "FeaturePage.jsx"
        ).read_text(encoding="utf-8")
        self.assertGreaterEqual(feature_page.count("broadcastTxHash: txHash"), 2)
        self.assertIn("Do not send again until this hash is checked.", feature_page)
        self.assertIn("the reservation remains pending and was not cancelled", feature_page)
        self.assertIn('if (rejected && transactionId)', feature_page)
        self.assertIn("Retry on-chain verification", feature_page)
        self.assertIn('JSON.stringify({ transaction_id: transaction.id, tx_hash: transaction.tx_hash })', feature_page)


    def test_broadcast_hash_is_committed_before_rpc_verification_can_fail(self):
        class Cursor:
            def __init__(self, row):
                self.row = row
            def fetchone(self):
                return self.row

        class Connection:
            def __init__(self):
                self.updates = []
                self.commits = 0
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def execute(self, query, params=()):
                normalized = " ".join(query.split())
                if normalized.startswith("SELECT id,asset FROM transactions"):
                    return Cursor(("tx-1", "ETH"))
                if normalized.startswith("SELECT reserved_balance FROM assets"):
                    return Cursor((Decimal("0.5"),))
                if normalized.startswith("SELECT id,asset,amount,status,destination,network,tx_hash,from_address,type,reference FROM transactions"):
                    return Cursor(("tx-1", "ETH", "0.1", "pending", "0x" + "2" * 40,
                                   "ethereum", None, "0x" + "1" * 40, "send", "WWTX-TEST"))
                if normalized.startswith("UPDATE transactions SET tx_hash=%s,status='broadcast_pending'"):
                    self.updates.append((normalized, params))
                    return Cursor(None)
                raise AssertionError("Unexpected settlement SQL: " + normalized)
            def commit(self):
                self.commits += 1

        connection = Connection()
        tx_hash = "0x" + "a" * 64

        def fail_verification(*_args, **_kwargs):
            self.assertEqual(connection.commits, 1)
            self.assertEqual(connection.updates[0][1], (tx_hash, "tx-1", "wallet-1"))
            raise RuntimeError("RPC temporarily unavailable")

        with patch.object(main, "db", return_value=connection):
            with patch.object(main, "record_wallet_audit_event"):
                with patch.object(main, "verify_evm_settlement", side_effect=fail_verification):
                    with self.assertRaisesRegex(RuntimeError, "RPC temporarily unavailable"):
                        main.settle_transaction(
                            SimpleNamespace(transaction_id="tx-1", tx_hash=tx_hash),
                            {"id": "user-1", "wallet_id": "wallet-1", "email": "user@example.test"},
                        )

        self.assertEqual(connection.commits, 1)
        self.assertEqual(len(connection.updates), 1)

    def test_invalid_broadcast_hash_is_rejected_before_persistence(self):
        class Cursor:
            def __init__(self, row):
                self.row = row
            def fetchone(self):
                return self.row

        class Connection:
            def __init__(self):
                self.updates = []
                self.commits = 0
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def execute(self, query, params=()):
                normalized = " ".join(query.split())
                if normalized.startswith("SELECT id,asset FROM transactions"):
                    return Cursor(("tx-1", "ETH"))
                if normalized.startswith("SELECT reserved_balance FROM assets"):
                    return Cursor((Decimal("0.5"),))
                if normalized.startswith("SELECT id,asset,amount,status,destination,network,tx_hash,from_address,type,reference FROM transactions"):
                    return Cursor(("tx-1", "ETH", "0.1", "pending", "0x" + "2" * 40,
                                   "ethereum", None, "0x" + "1" * 40, "send", "WWTX-TEST"))
                if normalized.startswith("UPDATE transactions"):
                    self.updates.append((normalized, params))
                    return Cursor(None)
                raise AssertionError("Unexpected settlement SQL: " + normalized)
            def commit(self):
                self.commits += 1

        connection = Connection()
        with patch.object(main, "db", return_value=connection):
            with self.assertRaises(main.HTTPException) as raised:
                main.settle_transaction(
                    SimpleNamespace(transaction_id="tx-1", tx_hash="not-a-transaction-hash"),
                    {"id": "user-1", "wallet_id": "wallet-1", "email": "user@example.test"},
                )

        self.assertEqual(raised.exception.status_code, 400)
        self.assertEqual(connection.updates, [])
        self.assertEqual(connection.commits, 0)


    def test_polygon_native_transaction_sync_stops_before_block_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Polygon blocks must not be queried on the wrong chain")

        with patch.object(main, "wallet_owns_network_address", return_value=True), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_native_transactions(
                {"wallet_id": "wallet_test"}, "https://polygon.example", "polygon", wallet_address=wallet
            )

        self.assertEqual(imported, [])
        self.assertIn("transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

class PolygonTransactionSyncCoverageTests(unittest.TestCase):
    def test_polygon_token_transaction_sync_stops_before_log_reads_on_wrong_chain(self):
        wallet = "0x" + "1" * 40
        contract = "0x" + "2" * 40
        calls = []

        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId":
                return hex(1)
            raise AssertionError("Polygon token logs must not be queried on the wrong chain")

        with patch.object(main, "wallet_owns_network_address", return_value=True), \
             patch.object(main, "rpc_call", side_effect=fake_rpc):
            imported, warning = main.sync_evm_token_transactions(
                {"wallet_id": "wallet_test"}, "https://polygon.example", "polygon",
                contract, "USDT-POL", wallet_address=wallet,
            )

        self.assertEqual(imported, [])
        self.assertIn("polygon USDT-POL transaction service unavailable", warning)
        self.assertEqual(calls, ["eth_chainId"])

    def test_polygon_verified_address_is_included_in_transaction_sync(self):
        wallet = "0x" + "1" * 40
        user = {"id": "user_test", "wallet_id": "wallet_test"}
        connection = Mock()
        connection.execute.return_value.fetchall.return_value = []

        with (
            patch.object(main, "configured_addresses", return_value=[{
                "network": "polygon", "address": wallet, "ownership_verified": True,
            }]),
            patch.object(main, "ETH_RPC_URL", ""),
            patch.object(main, "BSC_RPC_URL", ""),
            patch.object(main, "POLYGON_RPC_URL", "https://polygon.example"),
            patch.object(main, "SEPOLIA_RPC_URL", ""),
            patch.object(main, "require_polygon_rpc", return_value=137) as chain_check,
            patch.object(main, "sync_evm_native_transactions", return_value=([], None)) as native_sync,
            patch.object(main, "wallet_sync_token_rows", return_value=[]),
            patch.object(main, "db", side_effect=lambda: nullcontext(connection)),
            patch.object(main, "wallet_snapshot", return_value=([], [], {})),
        ):
            result = main.sync_transactions(user)

        chain_check.assert_called_once_with("https://polygon.example")
        native_sync.assert_called_once_with(user, "https://polygon.example", "polygon", wallet)
        self.assertEqual(result["status"], "synced")
        self.assertEqual(result["imported"], [])



class PolygonAddressBalanceInspectionTests(unittest.TestCase):
    def test_polygon_address_balance_checks_chain_and_returns_pol(self):
        address = "0x" + "1" * 40
        calls = []
        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId": return hex(137)
            if method == "eth_getBalance": return hex(2 * 10**18)
            if method == "eth_blockNumber": return "0x123"
            raise AssertionError("Unexpected RPC method: " + method)
        connection = Mock()
        connection.execute.return_value.fetchall.return_value = []
        with patch.object(main, "rpc_call", side_effect=fake_rpc), patch.object(main, "db", side_effect=lambda: nullcontext(connection)):
            result = main._inspect_evm_address(address, "polygon", "https://polygon.example")
        self.assertEqual(result["native_symbol"], "POL")
        self.assertEqual(result["on_chain_balance"], 2.0)
        self.assertEqual(result["block_number"], 0x123)
        self.assertEqual(calls, ["eth_chainId", "eth_getBalance", "eth_blockNumber"])

    def test_polygon_address_balance_rejects_wrong_chain_before_balance_read(self):
        address = "0x" + "1" * 40
        calls = []
        def fake_rpc(_url, method, _params):
            calls.append(method)
            if method == "eth_chainId": return hex(1)
            raise AssertionError("Polygon balance must not be read on Ethereum")
        with patch.object(main, "rpc_call", side_effect=fake_rpc):
            with self.assertRaises(main.HTTPException) as caught:
                main._inspect_evm_address(address, "polygon", "https://wrong-chain.example")
        self.assertEqual(caught.exception.status_code, 503)
        self.assertEqual(calls, ["eth_chainId"])

    def test_polygon_address_balance_route_uses_polygon_rpc(self):
        address = "0x" + "1" * 40
        expected = {"network": "polygon", "address": address, "native_symbol": "POL", "on_chain_balance": 1.0, "available_balance": 1.0, "balance_basis": "verified", "block_number": 10, "tokens": []}
        request = SimpleNamespace(network="polygon", address=address, compare_address=None)
        with patch.object(main, "POLYGON_RPC_URL", "https://polygon.example"), patch.object(main, "_inspect_evm_address", return_value=expected) as inspect:
            result = main.inspect_wallet_address(request, {"id": "user_test"})
        inspect.assert_called_once_with(address, "polygon", "https://polygon.example")
        self.assertEqual(result["native_symbol"], "POL")
