import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


class Result:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = list(rows or [])

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class Connection:
    def __init__(self, wallet=None, wallets=None):
        self.wallet = wallet
        self.wallets = list(wallets or [])
        self.statements = []
        self.committed = False

    def execute(self, sql, params=None):
        normalized = " ".join(sql.split()).lower()
        self.statements.append((normalized, params))
        if normalized.startswith("select id,name,wallet_number from wallets where id=%s and owner_id=%s"):
            return Result(self.wallet)
        if normalized.startswith("select id,name,created_at,wallet_number from wallets where owner_id=%s"):
            return Result(rows=self.wallets)
        if normalized.startswith("update users set active_wallet_id=%s where id=%s"):
            return Result()
        raise AssertionError("Unexpected SQL: " + normalized)

    def commit(self):
        self.committed = True


class Database:
    def __init__(self, connection):
        self.connection = connection

    def __enter__(self):
        return self.connection

    def __exit__(self, exc_type, exc, tb):
        return False


class ActiveWalletPersistenceTests(unittest.TestCase):
    def test_activation_persists_only_an_account_owned_wallet(self):
        connection = Connection(wallet=("wallet_2", "Savings", 12345678902))
        user = {"id": "user_1", "email": "owner@example.com", "wallet_id": "wallet_1"}
        with (
            patch.object(main, "db", return_value=Database(connection)),
            patch.object(main, "record_wallet_audit_event") as audit,
        ):
            result = main.activate_wallet(main.WalletActivateRequest(wallet_id="wallet_2"), user)

        self.assertEqual(result, {"wallet": {
            "id": "wallet_2", "name": "Savings", "wallet_number": "12345678902", "active": True,
        }})
        self.assertEqual(user["wallet_id"], "wallet_2")
        self.assertEqual(user["wallet_number"], "12345678902")
        self.assertTrue(connection.committed)
        update = next((sql, params) for sql, params in connection.statements if sql.startswith("update users"))
        self.assertEqual(update[1], ("wallet_2", "user_1"))
        owner_lookup = next((sql, params) for sql, params in connection.statements if sql.startswith("select id,name,wallet_number"))
        self.assertIn("owner_id=%s", owner_lookup[0])
        self.assertEqual(owner_lookup[1], ("wallet_2", "user_1"))
        audit.assert_called_once()
        self.assertEqual(audit.call_args.kwargs["action"], "wallet_activated")

    def test_foreign_wallet_cannot_become_active(self):
        from fastapi import HTTPException

        connection = Connection(wallet=None)
        user = {"id": "user_1", "email": "owner@example.com", "wallet_id": "wallet_1"}
        with (
            patch.object(main, "db", return_value=Database(connection)),
            patch.object(main, "record_wallet_audit_event") as audit,
        ):
            with self.assertRaises(HTTPException) as caught:
                main.activate_wallet(main.WalletActivateRequest(wallet_id="wallet_foreign"), user)

        self.assertEqual(caught.exception.status_code, 404)
        self.assertFalse(connection.committed)
        self.assertFalse(any(sql.startswith("update users") for sql, _ in connection.statements))
        audit.assert_not_called()
        self.assertEqual(user["wallet_id"], "wallet_1")

    def test_authenticated_pin_session_reloads_active_wallet_from_database(self):
        connection = Connection()
        connection.execute = lambda sql, params=None: (
            connection.statements.append((" ".join(sql.split()).lower(), params))
            or Result(("user_1", "owner@example.com", "Owner", "wallet_2", None, None, 12345678902))
        )
        with (
            patch.object(main, "DATABASE_URL", "postgresql://test"),
            patch.object(main, "db", return_value=Database(connection)),
        ):
            user = main.current_user("Bearer wwpin_test-session")

        self.assertEqual(user["wallet_id"], "wallet_2")
        self.assertEqual(user["wallet_number"], "12345678902")
        sql, params = connection.statements[0]
        self.assertIn("join users u on u.id=s.user_id", sql)
        self.assertIn("left join wallets w on w.id=u.active_wallet_id", sql)
        self.assertIn("s.session_type='pin'", sql)
        self.assertEqual(params, (main.sha("wwpin_test-session"),))

    def test_wallet_list_marks_exactly_the_database_active_wallet(self):
        connection = Connection(wallets=[
            ("wallet_1", "Personal", None, 12345678901),
            ("wallet_2", "Savings", None, 12345678902),
        ])
        with patch.object(main, "db", return_value=Database(connection)):
            result = main.list_wallets({"id": "user_1", "wallet_id": "wallet_2"})

        self.assertEqual(result["active_wallet_id"], "wallet_2")
        self.assertEqual([item["active"] for item in result["wallets"]], [False, True])
        self.assertEqual(connection.statements[0][1], ("user_1",))


if __name__ == "__main__":
    unittest.main()
