import sys
import unittest
import base64
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


VALID_MINT = "HBSuf6Dm9r2ebkwLUoaY8ScR2rq5L2CPTJpCbqMbtndF"
VALID_RECEIVER = "7FNyayYwgfrGb3mCsRttuJUkFQgsgDtrYBhhddKS6iVN"


def mainnet_rpc(_url, method, _params):
    if method == "getGenesisHash":
        return main.SOLANA_MAINNET_GENESIS_HASH
    if method == "getBalance":
        return {"value": 2_500_000_000}
    if method == "getAccountInfo" and _params and _params[0] == VALID_RECEIVER:
        return {"value": {"owner": "11111111111111111111111111111111", "executable": False, "data": ["", "base64"]}}
    if method == "getAccountInfo":
        return {
            "value": {
                "owner": main.SOLANA_SPL_TOKEN_PROGRAM_ID,
                "executable": False,
                "data": {
                    "program": "spl-token",
                    "parsed": {
                        "type": "mint",
                        "info": {
                            "decimals": 9,
                            "isInitialized": True,
                            "supply": str(10_000_000_000 * (10 ** 9)),
                            "mintAuthority": None,
                            "freezeAuthority": None,
                        },
                    },
                },
            },
        }
    if method == "getTokenSupply":
        return {"value": {"amount": str(10_000_000_000 * (10 ** 9)), "decimals": 9, "uiAmountString": "10000000000"}}
    raise AssertionError("Unexpected RPC method: " + method)


class BalmzPresaleReadinessTests(unittest.TestCase):
    def test_treasury_ownership_signature_binds_exact_solana_address_and_message(self):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives import serialization

        private_key = Ed25519PrivateKey.generate()
        public_key = private_key.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
        alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
        number = int.from_bytes(public_key, "big")
        encoded = ""
        while number:
            number, remainder = divmod(number, 58)
            encoded = alphabet[remainder] + encoded
        address = ("1" * (len(public_key) - len(public_key.lstrip(b"\x00")))) + (encoded or "1")
        message = "World Wallet AI treasury proof\nTreasury: " + address
        signature = base64.b64encode(private_key.sign(message.encode("utf-8"))).decode("ascii")

        self.assertTrue(main._verify_balmz_treasury_ownership_signature(address, message, signature))
        self.assertFalse(main._verify_balmz_treasury_ownership_signature(address, message + " changed", signature))
        self.assertFalse(main._verify_balmz_treasury_ownership_signature(VALID_RECEIVER, message, signature))
        self.assertFalse(main._verify_balmz_treasury_ownership_signature(address, message, "not-base64"))

    def test_treasury_ownership_proof_expires_after_thirty_days(self):
        now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        self.assertTrue(main._balmz_treasury_proof_is_current(now - timedelta(days=29), now))
        self.assertTrue(main._balmz_treasury_proof_is_current(now - timedelta(days=30), now))
        self.assertFalse(main._balmz_treasury_proof_is_current(now - timedelta(days=30, seconds=1), now))

    def test_treasury_ownership_proof_rejects_future_and_naive_timestamps(self):
        now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        self.assertFalse(main._balmz_treasury_proof_is_current(now + timedelta(seconds=1), now))
        self.assertFalse(main._balmz_treasury_proof_is_current(datetime(2026, 11, 27, 11, 0), now))
        self.assertFalse(main._balmz_treasury_proof_is_current(None, now))

    def test_presale_allocation_reconciliation_accepts_matching_ledger_and_reservations(self):
        result = main._balmz_presale_allocation_reconciliation(
            "1000000000", "125.5", "25", "125.5", "25"
        )
        self.assertTrue(result["reconciled"])
        self.assertTrue(all(result["checks"].values()))

    def test_presale_allocation_reconciliation_detects_counter_drift_and_cap_overrun(self):
        drift = main._balmz_presale_allocation_reconciliation(1000, 100, 50, 99, 50)
        self.assertFalse(drift["reconciled"])
        self.assertFalse(drift["checks"]["allocated_matches_ledger"])
        over_cap = main._balmz_presale_allocation_reconciliation(100, 80, 30, 80, 30)
        self.assertFalse(over_cap["reconciled"])
        self.assertFalse(over_cap["checks"]["within_cap"])

    def test_presale_allocation_reconciliation_rejects_invalid_numeric_metadata(self):
        for values in (
            (100, -1, 0, -1, 0),
            (100, 1, 0, float("nan"), 0),
            (0, 0, 0, 0, 0),
        ):
            with self.subTest(values=values):
                result = main._balmz_presale_allocation_reconciliation(*values)
                self.assertFalse(result["reconciled"])
                self.assertIn("valid_numeric_metadata", result["checks"])

    def test_unconfigured_presale_is_planning_only_and_payments_stay_disabled(self):
        with patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""), patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", ""):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertEqual(result["stage"], "planning")
        self.assertEqual(result["presale_price_usd"], 12.0)
        self.assertEqual(result["launch_target"], "1 BALMZ-SOL = 1 SOL")
        self.assertFalse(result["launch_price_guaranteed"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertIsNone(result["production_mint"])
        self.assertEqual(result["devnet_mint"], main.BALMZ_SOLANA_DEVNET_MINT)
        self.assertFalse(result["readiness"]["production_mint_verified"])
        self.assertTrue(result["readiness"]["payment_verification_implemented"])
        self.assertTrue(result["readiness"]["payment_intents_implemented"])
        self.assertTrue(result["readiness"]["atomic_settlement_implemented"])
        self.assertTrue(result["readiness"]["presale_allocation_ledger_implemented"])
        self.assertTrue(result["warnings"])

    def test_verified_ten_billion_solana_allocation_does_not_enable_presale(self):
        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=mainnet_rpc),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["readiness"]["production_mint_verified"])
        self.assertTrue(result["readiness"]["supply_matches_target"])
        self.assertTrue(result["readiness"]["mint_authority_revoked"])
        self.assertEqual(result["observed_supply"], 10_000_000_000)
        self.assertEqual(result["target_supply"], 10_000_000_000)
        self.assertEqual(result["solana_mainnet_allocation"], 10_000_000_000)
        self.assertEqual(result["initial_presale_tranche"], 1_000_000_000)
        self.assertTrue(result["initial_presale_tranche_within_allocation"])
        self.assertEqual(result["remaining_solana_allocation_after_initial_tranche"], 9_000_000_000)
        self.assertEqual(result["global_max_supply"], 31_000_000_000)
        self.assertTrue(result["receiving_address_configured"])
        self.assertTrue(result["presale_receiving_address_mainnet_verified"])
        self.assertTrue(result["presale_receiving_address_account_exists"])
        self.assertTrue(result["readiness"]["receiving_address_system_account_verified"])
        self.assertTrue(result["presale_receiving_address_has_positive_sol_balance"])
        self.assertEqual(result["presale_receiving_balance_sol"], 2.5)
        self.assertFalse(result["payment_acceptance_enabled"])


    def test_holding_wallet_reports_finalized_mainnet_spl_balance(self):
        def rpc_with_holding_balance(url, method, params):
            if method == "getTokenAccountsByOwner":
                return {
                    "value": [{
                        "account": {
                            "owner": main.SOLANA_SPL_TOKEN_PROGRAM_ID,
                            "data": {
                                "parsed": {
                                    "info": {
                                        "mint": VALID_MINT,
                                        "owner": VALID_RECEIVER,
                                        "tokenAmount": {
                                            "amount": "1234567890",
                                            "decimals": 9,
                                        },
                                    },
                                },
                            },
                        },
                    }],
                }
            return mainnet_rpc(url, method, params)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "BALMZ_SOLANA_MAINNET_HOLDING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_with_holding_balance),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        holding = result["holding_wallet"]
        self.assertEqual(holding["status"], "verified")
        self.assertTrue(holding["balance_verified"])
        self.assertEqual(holding["balance"], "1.23456789")
        self.assertEqual(holding["raw_amount"], "1234567890")
        self.assertEqual(holding["token_account_count"], 1)
        self.assertEqual(holding["commitment"], "finalized")
        self.assertTrue(result["readiness"]["holding_wallet_balance_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])

    def test_malformed_holding_wallet_rpc_data_fails_closed_without_changing_payment_gate(self):
        def rpc_with_malformed_holding(url, method, params):
            if method == "getTokenAccountsByOwner":
                return {"value": [{"account": None}]}
            return mainnet_rpc(url, method, params)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "BALMZ_SOLANA_MAINNET_HOLDING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_with_malformed_holding),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        holding = result["holding_wallet"]
        self.assertEqual(holding["status"], "verification_failed")
        self.assertFalse(holding["balance_verified"])
        self.assertIsNone(holding["balance"])
        self.assertFalse(result["readiness"]["holding_wallet_balance_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])


    def test_receiver_with_zero_balance_is_not_marked_funded(self):
        def rpc_zero_balance(_url, method, params):
            if method == "getGenesisHash":
                return main.SOLANA_MAINNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 0}
            if method == "getAccountInfo" and params and params[0] == VALID_RECEIVER:
                return {"value": {"owner": "11111111111111111111111111111111", "executable": False, "data": ["", "base64"]}}
            return mainnet_rpc(_url, method, params)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_zero_balance),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["presale_receiving_address_mainnet_verified"])
        self.assertFalse(result["presale_receiving_address_has_positive_sol_balance"])
        self.assertEqual(result["presale_receiving_balance_sol"], 0.0)
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("no positive SOL balance" in warning for warning in result["warnings"]))

    def test_receiver_missing_from_mainnet_is_not_a_valid_funded_treasury(self):
        def rpc_missing_receiver(_url, method, _params):
            if method == "getGenesisHash":
                return main.SOLANA_MAINNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 0}
            if method == "getAccountInfo":
                return {"value": None}
            raise AssertionError("Unexpected RPC method: " + method)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_missing_receiver),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["receiving_address_configured"])
        self.assertTrue(result["presale_receiving_address_mainnet_verified"])
        self.assertFalse(result["presale_receiving_address_account_exists"])
        self.assertFalse(result["presale_receiving_address_has_positive_sol_balance"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("no on-chain account" in warning for warning in result["warnings"]))


    def test_receiver_owned_by_non_system_program_is_not_accepted_as_treasury_wallet(self):
        def rpc_non_system_owner(_url, method, params):
            if method == "getGenesisHash":
                return main.SOLANA_MAINNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 2_500_000_000}
            if method == "getAccountInfo" and params and params[0] == VALID_RECEIVER:
                return {"value": {"owner": main.SOLANA_SPL_TOKEN_PROGRAM_ID, "executable": False, "data": ["", "base64"]}}
            return mainnet_rpc(_url, method, params)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_non_system_owner),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["presale_receiving_address_account_exists"])
        self.assertFalse(result["readiness"]["receiving_address_system_account_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("not verified as a non-executable System Program wallet" in warning for warning in result["warnings"]))

    def test_executable_system_program_account_is_not_accepted_as_treasury_wallet(self):
        def rpc_executable(_url, method, params):
            if method == "getGenesisHash":
                return main.SOLANA_MAINNET_GENESIS_HASH
            if method == "getBalance":
                return {"value": 2_500_000_000}
            if method == "getAccountInfo" and params and params[0] == VALID_RECEIVER:
                return {"value": {"owner": "11111111111111111111111111111111", "executable": True, "data": ["", "base64"]}}
            return mainnet_rpc(_url, method, params)

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_executable),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertFalse(result["readiness"]["receiving_address_system_account_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])


    def test_mint_account_must_be_initialized_and_non_executable(self):
        for metadata in (
            {"executable": True, "isInitialized": True},
            {"executable": False, "isInitialized": False},
        ):
            def rpc_invalid_metadata(_url, method, params):
                response = mainnet_rpc(_url, method, params)
                if method == "getAccountInfo" and params and params[0] != VALID_RECEIVER:
                    response["value"]["executable"] = metadata["executable"]
                    response["value"]["data"]["parsed"]["info"]["isInitialized"] = metadata["isInitialized"]
                return response

            with (
                self.subTest(metadata=metadata),
                patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
                patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", ""),
                patch.object(main, "rpc_call", side_effect=rpc_invalid_metadata),
            ):
                result = main.balmz_presale_status({"id": "test-user"})

            self.assertFalse(result["readiness"]["production_mint_verified"])
            self.assertFalse(result["payment_acceptance_enabled"])

    def test_mint_parsed_and_token_supply_rpc_amounts_must_match(self):
        def rpc_inconsistent_supply(_url, method, params):
            response = mainnet_rpc(_url, method, params)
            if method == "getAccountInfo" and params and params[0] != VALID_RECEIVER:
                response["value"]["data"]["parsed"]["info"]["supply"] = "1"
            return response

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", ""),
            patch.object(main, "rpc_call", side_effect=rpc_inconsistent_supply),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["readiness"]["production_mint_verified"])
        self.assertFalse(result["readiness"]["supply_matches_target"])
        self.assertIsNone(result["observed_supply"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("missing or inconsistent" in warning for warning in result["warnings"]))

    def test_mint_authority_still_enabled_is_not_fixed_supply(self):
        def rpc_with_authority(_url, method, params):
            result = mainnet_rpc(_url, method, params)
            if method == "getAccountInfo" and params and params[0] != VALID_RECEIVER:
                result["value"]["data"]["parsed"]["info"]["mintAuthority"] = VALID_RECEIVER
            return result

        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
            patch.object(main, "rpc_call", side_effect=rpc_with_authority),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertTrue(result["readiness"]["production_mint_verified"])
        self.assertTrue(result["readiness"]["supply_matches_target"])
        self.assertFalse(result["readiness"]["mint_authority_revoked"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("mint authority is still enabled" in warning for warning in result["warnings"]))

    def test_wrong_mainnet_cluster_fails_closed(self):
        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
            patch.object(main, "rpc_call", return_value=main.SOLANA_DEVNET_GENESIS_HASH),
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        self.assertFalse(result["readiness"]["production_mint_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])
        self.assertTrue(any("could not be verified" in warning for warning in result["warnings"]))

    def test_mainnet_read_only_verifiers_reject_insecure_rpc_urls_before_rpc(self):
        for rpc_url in (
            "http://solana-mainnet.example",
            "not-a-url",
            "https://user:password@solana-mainnet.example",
        ):
            with (
                self.subTest(rpc_url=rpc_url),
                patch.object(main, "SOLANA_MAINNET_RPC_URL", rpc_url),
                patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", VALID_MINT),
                patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
                patch.object(main, "rpc_call") as rpc,
            ):
                result = main.balmz_presale_status({"id": "test-user"})
            rpc.assert_not_called()
            self.assertFalse(result["readiness"]["production_mint_verified"])
            self.assertFalse(result["readiness"]["receiving_address_mainnet_verified"])
            self.assertFalse(result["payment_acceptance_enabled"])
            self.assertTrue(any("could not be verified" in warning for warning in result["warnings"]))

    def test_devnet_rpc_cluster_validation_remains_separate(self):
        with patch.object(main, "rpc_call", return_value=main.SOLANA_DEVNET_GENESIS_HASH) as rpc:
            result = main.require_solana_rpc_cluster(
                "https://api.devnet.solana.com",
                main.SOLANA_DEVNET_GENESIS_HASH,
                "Solana Devnet",
            )
        self.assertEqual(result, main.SOLANA_DEVNET_GENESIS_HASH)
        rpc.assert_called_once()

    def test_invalid_mint_address_is_not_queried(self):
        with (
            patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", "not-a-solana-address"),
            patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", ""),
            patch.object(main, "rpc_call") as rpc,
        ):
            result = main.balmz_presale_status({"id": "test-user"})

        rpc.assert_not_called()
        self.assertIsNone(result["production_mint"])
        self.assertFalse(result["readiness"]["production_mint_verified"])
        self.assertFalse(result["payment_acceptance_enabled"])


    def test_treasury_balance_rejects_malformed_lamport_metadata(self):
        invalid_balances = (True, -1, 1.5, "2500000000", None)
        for invalid_balance in invalid_balances:
            def rpc_invalid_balance(_url, method, _params):
                if method == "getGenesisHash":
                    return main.SOLANA_MAINNET_GENESIS_HASH
                if method == "getBalance":
                    return {"value": invalid_balance}
                raise AssertionError("Treasury account lookup must not run after invalid balance metadata")

            with (
                self.subTest(balance=invalid_balance),
                patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
                patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
                patch.object(main, "rpc_call", side_effect=rpc_invalid_balance),
            ):
                result = main.balmz_presale_status({"id": "test-user"})

            self.assertFalse(result["presale_receiving_address_mainnet_verified"])
            self.assertIsNone(result["presale_receiving_balance_sol"])
            self.assertFalse(result["presale_receiving_address_has_positive_sol_balance"])
            self.assertFalse(result["payment_acceptance_enabled"])
            self.assertTrue(any("balance could not be verified" in warning for warning in result["warnings"]))


    def test_treasury_requires_exact_non_executable_system_account_metadata(self):
        invalid_accounts = (
            {"executable": False},
            {"owner": "11111111111111111111111111111111"},
            {"owner": main.SOLANA_SPL_TOKEN_PROGRAM_ID, "executable": False},
            {"owner": "11111111111111111111111111111111", "executable": 0},
            {"owner": "11111111111111111111111111111111", "executable": None},
        )
        for account_metadata in invalid_accounts:
            def rpc_invalid_account(_url, method, params):
                if method == "getGenesisHash":
                    return main.SOLANA_MAINNET_GENESIS_HASH
                if method == "getBalance":
                    return {"value": 2_500_000_000}
                if method == "getAccountInfo" and params and params[0] == VALID_RECEIVER:
                    return {"value": {**account_metadata, "data": ["", "base64"]}}
                return mainnet_rpc(_url, method, params)

            with (
                self.subTest(account=account_metadata),
                patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
                patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
                patch.object(main, "rpc_call", side_effect=rpc_invalid_account),
            ):
                result = main.balmz_presale_status({"id": "test-user"})

            self.assertTrue(result["presale_receiving_address_account_exists"])
            self.assertFalse(result["readiness"]["receiving_address_system_account_verified"])
            self.assertFalse(result["payment_acceptance_enabled"])
            self.assertTrue(any("not verified as a non-executable System Program wallet" in warning for warning in result["warnings"]))


    def test_treasury_account_info_requires_object_response_metadata(self):
        malformed_values = (None, [], "account", 0, True)
        for account_value in malformed_values:
            def rpc_malformed_account(_url, method, params):
                if method == "getGenesisHash":
                    return main.SOLANA_MAINNET_GENESIS_HASH
                if method == "getBalance":
                    return {"value": 2_500_000_000}
                if method == "getAccountInfo" and params and params[0] == VALID_RECEIVER:
                    return {"value": account_value}
                return mainnet_rpc(_url, method, params)

            with (
                self.subTest(account_value=account_value),
                patch.object(main, "BALMZ_SOLANA_MAINNET_MINT", ""),
                patch.object(main, "BALMZ_PRESALE_RECEIVING_ADDRESS", VALID_RECEIVER),
                patch.object(main, "rpc_call", side_effect=rpc_malformed_account),
            ):
                result = main.balmz_presale_status({"id": "test-user"})

            self.assertFalse(result["presale_receiving_address_account_exists"])
            self.assertFalse(result["readiness"]["receiving_address_system_account_verified"])
            self.assertFalse(result["payment_acceptance_enabled"])
            self.assertTrue(any("no on-chain account" in warning for warning in result["warnings"]))


    def test_delivery_status_queries_are_owner_scoped_and_excludes_stale_recipient_proofs(self):
        from unittest.mock import MagicMock

        now = datetime.now(timezone.utc)
        allocation_rows = [
            ("allocation-1", "12.000000001", "12000000001", "payment-signature", 12345, now, None, None, None)
        ]
        recipient_rows = [
            (VALID_RECEIVER, now - timedelta(days=2)),
            ("11111111111111111111111111111111", now - timedelta(days=31)),
        ]
        allocation_cursor = MagicMock()
        allocation_cursor.fetchall.return_value = allocation_rows
        recipient_cursor = MagicMock()
        recipient_cursor.fetchall.return_value = recipient_rows
        connection = MagicMock()
        connection.execute.side_effect = [allocation_cursor, recipient_cursor]
        database_context = MagicMock()
        database_context.__enter__.return_value = connection

        with patch.object(main, "db", return_value=database_context):
            result = main.balmz_presale_delivery_status({"id": "buyer-a"})

        self.assertEqual(result["allocation_count"], 1)
        self.assertEqual(result["allocations"][0]["token_amount"], "12.000000001")
        self.assertEqual(result["allocations"][0]["delivery_state"], "allocated_delivery_pending")
        self.assertEqual(result["recipient"]["verified_mainnet_addresses"], [VALID_RECEIVER])
        self.assertTrue(result["recipient"]["recipient_selection_required"])
        self.assertIsNone(result["recipient"]["auto_selected_recipient"])
        self.assertFalse(result["delivery_enabled"])
        self.assertFalse(result["transaction_authorized"])
        self.assertFalse(result["presale_release_gate_changed"])

        self.assertEqual(connection.execute.call_count, 2)
        allocation_sql, allocation_params = connection.execute.call_args_list[0].args
        recipient_sql, recipient_params = connection.execute.call_args_list[1].args
        self.assertIn("WHERE owner_id=%s", allocation_sql)
        self.assertIn("WHERE w.owner_id=%s", recipient_sql)
        self.assertEqual(allocation_params, ("buyer-a",))
        self.assertEqual(recipient_params, ("buyer-a",))

    def test_delivery_recipient_proof_freshness_accepts_thirty_days_and_rejects_older(self):
        now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        self.assertTrue(main._balmz_delivery_recipient_proof_is_current(now - timedelta(days=29), now))
        self.assertTrue(main._balmz_delivery_recipient_proof_is_current(now - timedelta(days=30), now))
        self.assertFalse(main._balmz_delivery_recipient_proof_is_current(now - timedelta(days=30, seconds=1), now))

    def test_delivery_recipient_proof_freshness_rejects_future_naive_and_missing(self):
        now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        self.assertFalse(main._balmz_delivery_recipient_proof_is_current(now + timedelta(seconds=1), now))
        self.assertFalse(main._balmz_delivery_recipient_proof_is_current(datetime(2026, 11, 27, 11, 0), now))
        self.assertFalse(main._balmz_delivery_recipient_proof_is_current(None, now))

    def test_delivery_recipient_status_never_auto_selects_verified_address(self):
        result = main._balmz_presale_delivery_recipient_status([VALID_RECEIVER, VALID_RECEIVER])
        self.assertEqual(result["verified_mainnet_addresses"], [VALID_RECEIVER])
        self.assertTrue(result["recipient_selection_required"])
        self.assertIsNone(result["auto_selected_recipient"])
        self.assertEqual(result["state"], "buyer_confirmation_required")

    def test_delivery_recipient_status_requires_verified_mainnet_address(self):
        result = main._balmz_presale_delivery_recipient_status([])
        self.assertEqual(result["verified_mainnet_addresses"], [])
        self.assertTrue(result["recipient_selection_required"])
        self.assertIsNone(result["auto_selected_recipient"])
        self.assertEqual(result["state"], "recipient_verification_required")

    def test_delivery_recipient_status_rejects_invalid_candidates(self):
        result = main._balmz_presale_delivery_recipient_status(["not-a-solana-address"])
        self.assertEqual(result["verified_mainnet_addresses"], [])
        self.assertEqual(result["state"], "recipient_verification_required")


if __name__ == "__main__":
    unittest.main()
