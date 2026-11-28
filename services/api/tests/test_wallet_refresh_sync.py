import unittest
from unittest.mock import patch

try:
    from services.api import main
except ModuleNotFoundError:
    import main


class WalletRefreshSyncTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "user-test", "wallet_id": "wallet-test"}

    def test_refresh_uses_balance_only_sync_then_one_transaction_sync(self):
        balance_result = {
            "updates": [],
            "warnings": [],
            "bitcoin_transactions": [],
            "network_status": {"solana-devnet": {"status": "not_configured"}},
            "last_balance_sync_at": None,
        }
        transaction_result = {"imported": [], "warnings": []}

        with (
            patch.object(main, "_sync_wallet_impl", return_value=balance_result) as balance_sync,
            patch.object(main, "sync_transactions", return_value=transaction_result) as transaction_sync,
            patch.object(main, "wallet_snapshot", return_value=([], [], {})),
        ):
            response = main.refresh_wallet(self.user)

        balance_sync.assert_called_once_with(self.user, include_transactions=False)
        transaction_sync.assert_called_once_with(self.user)
        self.assertEqual(response["status"], "refreshed")
        self.assertEqual(response["warnings"], [])

    def test_public_wallet_sync_keeps_transaction_history_enabled(self):
        expected = {"status": "synced"}
        with patch.object(main, "_sync_wallet_impl", return_value=expected) as sync_impl:
            response = main.sync_wallet(self.user)

        sync_impl.assert_called_once_with(self.user, include_transactions=True)
        self.assertEqual(response, expected)




    def test_sync_reads_verified_polygon_native_balance_into_portfolio_asset(self):
        from decimal import Decimal

        address = "0x1111111111111111111111111111111111111111"

        class Rows:
            def __init__(self, rows):
                self.rows = rows
            def fetchall(self):
                return list(self.rows)

        class Connection:
            def __init__(self):
                self.executed = []
                self.committed = False
            def execute(self, sql, params=None):
                self.executed.append((sql, params))
                if "FROM wallet_addresses" in sql:
                    return Rows([("polygon", address, True)])
                if "FROM token_registry" in sql:
                    return Rows([])
                return Rows([])
            def commit(self):
                self.committed = True

        class Database:
            def __init__(self, connection):
                self.connection = connection
            def __enter__(self):
                return self.connection
            def __exit__(self, exc_type, exc, tb):
                return False

        connection = Connection()
        with (
            patch.object(main, "db", return_value=Database(connection)),
            patch.object(main, "wallet_network_address", side_effect=lambda _user, network: address if network == "polygon" else None),
            patch.object(main, "valid_evm_address", return_value=True),
            patch.object(main, "POLYGON_RPC_URL", "https://polygon-rpc.invalid"),
            patch.object(main, "require_polygon_rpc", return_value=137) as chain_check,
            patch.object(main, "evm_balance", return_value=Decimal("1.25")) as balance_reader,
            patch.object(main, "wallet_sync_token_rows", return_value=[]),
            patch.object(main, "wallet_snapshot", return_value=([], [], {"wallet_id": "wallet-test"})),
            patch.object(main, "_network_sync_status", return_value={"polygon": {"status": "healthy"}}),
        ):
            result = main._sync_wallet_impl(self.user, include_transactions=False)

        self.assertEqual(result["status"], "synced")
        self.assertIn({"network": "polygon", "asset": "POL", "balance": 1.25}, result["updates"])
        self.assertEqual(result["network_status"]["polygon"]["status"], "healthy")
        chain_check.assert_called_once_with("https://polygon-rpc.invalid")
        balance_reader.assert_called_once_with("https://polygon-rpc.invalid", address)
        self.assertTrue(connection.committed)
        pol_write = next(
            params for sql, params in connection.executed
            if "INSERT INTO assets" in sql and params and params[1] == "POL"
        )
        self.assertEqual(pol_write[1:4], ("POL", "Polygon", 1.25))

    def test_polygon_address_without_rpc_is_not_overwritten_with_zero(self):
        address = "0x1111111111111111111111111111111111111111"

        class Rows:
            def __init__(self, rows):
                self.rows = rows
            def fetchall(self):
                return list(self.rows)

        class Connection:
            def __init__(self):
                self.executed = []
                self.committed = False
            def execute(self, sql, params=None):
                self.executed.append((sql, params))
                if "FROM wallet_addresses" in sql:
                    return Rows([("polygon", address, True)])
                if "FROM token_registry" in sql:
                    return Rows([])
                return Rows([])
            def commit(self):
                self.committed = True

        class Database:
            def __init__(self, connection):
                self.connection = connection
            def __enter__(self):
                return self.connection
            def __exit__(self, exc_type, exc, tb):
                return False

        connection = Connection()
        with (
            patch.object(main, "db", return_value=Database(connection)),
            patch.object(main, "wallet_network_address", side_effect=lambda _user, network: address if network == "polygon" else None),
            patch.object(main, "valid_evm_address", return_value=True),
            patch.object(main, "POLYGON_RPC_URL", ""),
            patch.object(main, "evm_balance") as balance_reader,
            patch.object(main, "wallet_sync_token_rows", return_value=[]),
            patch.object(main, "wallet_snapshot", return_value=([], [], {"wallet_id": "wallet-test"})),
            patch.object(main, "_network_sync_status", return_value={"polygon": {"status": "not_configured"}}),
        ):
            result = main._sync_wallet_impl(self.user, include_transactions=False)

        self.assertEqual(result["status"], "synced_with_warnings")
        self.assertNotIn("POL", [params[1] for sql, params in connection.executed if "INSERT INTO assets" in sql and params])
        self.assertIn("Polygon PoS Mainnet RPC is not configured; POL balance sync skipped", result["warnings"])
        balance_reader.assert_not_called()
        self.assertFalse(connection.committed)



if __name__ == "__main__":
    unittest.main()
