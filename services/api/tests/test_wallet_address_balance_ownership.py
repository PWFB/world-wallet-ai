import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


OWNER = "0x1111111111111111111111111111111111111111"


class Result:
    def __init__(self, row):
        self.row = row

    def fetchone(self):
        return self.row


class Connection:
    def __init__(self, verified=False):
        self.verified = verified

    def execute(self, sql, _params=None):
        normalized = " ".join(sql.split()).lower()
        if "from wallets" in normalized:
            return Result(("wallet-test",))
        if "from wallet_addresses" in normalized:
            return Result((self.verified,))
        raise AssertionError("Unexpected query: " + normalized)


class Database:
    def __init__(self, verified=False):
        self.verified = verified

    def __enter__(self):
        return Connection(self.verified)

    def __exit__(self, exc_type, exc, tb):
        return False


class WalletAddressBalanceOwnershipTests(unittest.TestCase):
    def test_unverified_attached_address_can_be_read_but_is_not_spend_eligible(self):
        user = {"id": "user-test", "wallet_id": "wallet-test"}
        with (
            patch.object(main, "db", return_value=Database()),
            patch.object(main, "valid_evm_address", return_value=True),
            patch.object(main, "ETH_RPC_URL", "https://ethereum.example"),
            patch.object(main, "require_ethereum_mainnet_rpc", return_value=1),
            patch.object(main, "evm_balance", return_value=0.125) as balance_reader,
        ):
            result = main.read_wallet_address_balance("wallet-test", "ethereum", OWNER, user)

        self.assertEqual(result["balance"], 0.125)
        self.assertTrue(result["read_only"])
        self.assertFalse(result["ownership_verified"])
        self.assertFalse(result["spend_eligible"])
        self.assertEqual(result["balance_scope"], "public_address_preview")
        balance_reader.assert_called_once_with("https://ethereum.example", OWNER)



    def test_polygon_native_balance_is_chain_checked_and_never_spend_eligible(self):
        user = {"id": "user-test", "wallet_id": "wallet-test"}
        with (
            patch.object(main, "db", return_value=Database(verified=True)),
            patch.object(main, "valid_evm_address", return_value=True),
            patch.object(main, "POLYGON_RPC_URL", "https://polygon.example"),
            patch.object(main, "require_polygon_rpc", return_value=137) as chain_check,
            patch.object(main, "evm_balance", return_value=1.25) as balance_reader,
        ):
            result = main.read_wallet_address_balance("wallet-test", "polygon", OWNER, user)

        self.assertEqual(result["asset"], "POL")
        self.assertEqual(result["balance"], 1.25)
        self.assertTrue(result["read_only"])
        self.assertTrue(result["ownership_verified"])
        self.assertFalse(result["spend_eligible"])
        self.assertIn("Polygon transfers are not enabled", result["spend_eligibility_reason"])
        self.assertEqual(result["balance_scope"], "verified_wallet")
        chain_check.assert_called_once_with("https://polygon.example")
        balance_reader.assert_called_once_with("https://polygon.example", OWNER)

    def test_polygon_address_balance_rejects_a_wrong_chain_before_reading_balance(self):
        user = {"id": "user-test", "wallet_id": "wallet-test"}
        with (
            patch.object(main, "db", return_value=Database()),
            patch.object(main, "valid_evm_address", return_value=True),
            patch.object(main, "POLYGON_RPC_URL", "https://wrong-chain.example"),
            patch.object(main, "require_polygon_rpc", side_effect=ValueError("expected chain 137")),
            patch.object(main, "evm_balance") as balance_reader,
        ):
            with self.assertRaises(main.HTTPException) as caught:
                main.read_wallet_address_balance("wallet-test", "polygon", OWNER, user)

        self.assertEqual(caught.exception.status_code, 503)
        balance_reader.assert_not_called()

    def test_missing_solana_rpc_balance_is_unavailable_not_zero(self):
        user = {"id": "user-test", "wallet_id": "wallet-test"}
        with (
            patch.object(main, "db", return_value=Database()),
            patch.object(main, "valid_solana_address", return_value=True),
            patch.object(main, "SOLANA_MAINNET_RPC_URL", "https://solana.example"),
            patch.object(main, "require_solana_rpc_cluster", return_value=None),
            patch.object(main, "rpc_call", return_value={}),
        ):
            with self.assertRaises(main.HTTPException) as caught:
                main.read_wallet_address_balance(
                    "wallet-test", "solana_mainnet", "11111111111111111111111111111111", user
                )

        self.assertEqual(caught.exception.status_code, 503)
        self.assertIn("incomplete or invalid data", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
