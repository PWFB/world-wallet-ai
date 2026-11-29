import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


class TransferDestinationNetworkGuardTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "user_test", "wallet_id": "wallet_test"}

    def test_transfer_rejects_invalid_destination_for_evm_bitcoin_and_sepolia_before_database(self):
        cases = (
            ("ETH", "ethereum"),
            ("BNB", "bnb"),
            ("BTC", "bitcoin"),
            ("BALMZ-SEP", "sepolia"),
        )
        for asset, network in cases:
            with self.subTest(asset=asset, network=network):
                request = main.TransferRequest(
                    idempotency_key="transfer_guard_01",
                    asset=asset,
                    amount=Decimal("0.01"),
                    recipient="not-a-valid-destination",
                    network=network,
                )
                with patch.object(main, "db") as database:
                    with self.assertRaises(main.HTTPException) as caught:
                        main.transfer(request, self.user)
                self.assertEqual(caught.exception.status_code, 400)
                self.assertIn("Invalid recipient address", caught.exception.detail)
                database.assert_not_called()

    def test_withdrawal_rejects_invalid_destination_for_evm_bitcoin_and_sepolia_before_database(self):
        cases = (
            ("ETH", "ethereum"),
            ("BNB", "bnb"),
            ("BTC", "bitcoin"),
            ("BALMZ-SEP", "sepolia"),
        )
        for asset, network in cases:
            with self.subTest(asset=asset, network=network):
                request = main.WithdrawalRequest(
                    idempotency_key="withdraw_guard_01",
                    asset=asset,
                    amount=Decimal("0.01"),
                    destination="not-a-valid-destination",
                    network=network,
                )
                with patch.object(main, "db") as database:
                    with self.assertRaises(main.HTTPException) as caught:
                        main.withdrawal(request, self.user)
                self.assertEqual(caught.exception.status_code, 400)
                self.assertIn("Invalid destination address", caught.exception.detail)
                database.assert_not_called()

    def test_solana_devnet_is_not_enabled_for_transfer_or_withdrawal(self):
        for operation in ("transfer", "withdrawal"):
            with self.subTest(operation=operation):
                request_type = main.TransferRequest if operation == "transfer" else main.WithdrawalRequest
                destination_field = "recipient" if operation == "transfer" else "destination"
                request = request_type(
                    idempotency_key="sol_guard_001",
                    asset="SOL",
                    amount=Decimal("0.01"),
                    network="solana-devnet",
                    **{destination_field: "11111111111111111111111111111111"},
                )
                with patch.object(main, "db") as database:
                    with self.assertRaises(main.HTTPException) as caught:
                        getattr(main, operation)(request, self.user)
                self.assertEqual(caught.exception.status_code, 400)
                self.assertIn("not supported", caught.exception.detail)
                database.assert_not_called()

    def test_overlong_solana_devnet_asset_symbol_is_rejected_by_request_schema(self):
        for request_type, destination_field in (
            (main.TransferRequest, "recipient"),
            (main.WithdrawalRequest, "destination"),
        ):
            with self.subTest(request_type=request_type.__name__):
                with self.assertRaises(ValidationError):
                    request_type(
                        idempotency_key="sol_guard_002",
                        asset="BALMZ-SOL-DEVNET",
                        amount=Decimal("0.01"),
                        network="solana-devnet",
                        **{destination_field: "11111111111111111111111111111111"},
                    )


if __name__ == "__main__":
    unittest.main()
