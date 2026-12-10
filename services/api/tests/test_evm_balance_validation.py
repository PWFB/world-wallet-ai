import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


ADDRESS = "0x1111111111111111111111111111111111111111"
CONTRACT = "0x2222222222222222222222222222222222222222"


class EvmBalanceProviderValidationTests(unittest.TestCase):
    def test_native_balance_accepts_a_real_zero_from_rpc(self):
        with patch.object(main, "rpc_call", return_value="0x0"):
            self.assertEqual(main.evm_balance("https://rpc.example", ADDRESS), 0.0)

    def test_native_balance_accepts_a_nonzero_hex_result(self):
        with patch.object(main, "rpc_call", return_value="0x10"):
            self.assertEqual(main.evm_balance("https://rpc.example", ADDRESS), 16 / 10**18)

    def test_native_balance_rejects_missing_or_malformed_rpc_results(self):
        for raw in (None, "", "0x", "not-hex", 0, {}):
            with self.subTest(raw=raw), patch.object(main, "rpc_call", return_value=raw):
                with self.assertRaises(ValueError):
                    main.evm_balance("https://rpc.example", ADDRESS)

    def test_erc20_balance_accepts_a_real_zero_from_rpc(self):
        with patch.object(main, "rpc_call", return_value="0x0"):
            self.assertEqual(main.erc20_balance("https://rpc.example", CONTRACT, ADDRESS, 6), 0.0)

    def test_erc20_balance_respects_verified_decimal_metadata(self):
        with patch.object(main, "rpc_call", return_value="0x2625a0"):
            self.assertEqual(main.erc20_balance("https://rpc.example", CONTRACT, ADDRESS, 6), 2.5)

    def test_erc20_balance_rejects_missing_or_malformed_rpc_results(self):
        for raw in (None, "", "0x", "not-hex", 0, {}):
            with self.subTest(raw=raw), patch.object(main, "rpc_call", return_value=raw):
                with self.assertRaises(ValueError):
                    main.erc20_balance("https://rpc.example", CONTRACT, ADDRESS, 6)


if __name__ == "__main__":
    unittest.main()
