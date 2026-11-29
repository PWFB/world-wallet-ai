import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


class TransferDestinationNetworkGuardTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "user_test", "wallet_id": "wallet_test"}

    def test_transfer_rejects_invalid_destination_for_every_enabled_network_before_database(self):
        cases = (
            ("ETH", "ethereum"),
            ("BNB", "bnb"),
            ("BTC", "bitcoin"),
            ("BALMZ-SEP", "sepolia"),
            ("BALMZ-SOL-DEVNET", "solana-devnet"),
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

    def test_withdrawal_rejects_invalid_destination_for_every_enabled_network_before_database(self):
        cases = (
            ("ETH", "ethereum"),
            ("BNB", "bnb"),
            ("BTC", "bitcoin"),
            ("BALMZ-SEP", "sepolia"),
            ("BALMZ-SOL-DEVNET", "solana-devnet"),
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


if __name__ == "__main__":
    unittest.main()
