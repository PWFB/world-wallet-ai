# BALMZ Ethereum Mainnet conversion quote readiness

## Implemented in the World Wallet AI app

The wallet's **Convert BALMZ** screen now supports a read-only quote for the direct Ethereum Mainnet BALMZ/WETH Uniswap v3 pool only.

- BALMZ token: `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40`
- WETH: `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`
- Pool: `0xf6cf77729Aa6aa3ea45216Ed84D7D48aA6b939e9`
- Pool fee: 500 / 0.05%
- Uniswap v3 QuoterV2 (Ethereum Mainnet): `0x61fFE014bA17989E743c5F6cB21bF9697530B21e`
- Default public read-only RPC: `https://ethereum-rpc.publicnode.com`
- Optional public RPC override: `VITE_ETHEREUM_RPC_URL`

The quote reader:
1. Requires Ethereum Mainnet chain ID 1.
2. Confirms that BALMZ, WETH, the configured pool and QuoterV2 have deployed bytecode.
3. Confirms that the configured pool contains the expected BALMZ and WETH contracts and the configured 500 fee tier.
4. Reads pool active liquidity, `slot0`, and each token's ERC-20 balance held by the pool.
5. Calls `quoteExactInputSingle.staticCall` on QuoterV2 and records the quote block, output, fee tier and Quoter gas estimate.
6. Fails closed for unsupported pairs, wrong chain, wrong pool identity, missing code, zero active liquidity, zero-sided pool balances, or failed/zero quote output.

ETH is represented as WETH for this pool quote. The read-only screen does not wrap or unwrap ETH.

## Explicitly not implemented or enabled

- No OKX Exchange API connection, Convert estimate-quote request, or Convert trade request.
- No DEX router transaction builder or route execution.
- No token approval, Permit2 approval, wallet signature, transaction signing, or broadcast.
- No use of a wallet private key or seed phrase.
- No guaranteed fill, minimum output, price-impact guarantee, or fee-inclusive final settlement.
- No routes from BALMZ to USDT, USDC, BTC, BNB, or other assets.

The displayed Quoter gas estimate is a simulation output, not a final wallet transaction gas estimate. A successful quote does not guarantee the transaction will still be executable when submitted.

## Execution release gates

Keep swap execution disabled until a separate implementation passes all of these gates:

1. Re-evaluate current pool liquidity and actual quoted output for realistic size ranges; set explicit minimum liquidity and price-impact limits.
2. Add a supported router path that correctly handles native ETH/WETH and exact chain verification.
3. Validate the wallet's token balance, ETH gas balance, current allowance, spender and router addresses.
4. Add a fresh quote expiry, slippage-derived minimum output, deadline, gas estimate and transaction simulation.
5. Present a transaction review that binds the user's approval to the exact chain, input amount, output token, minimum output, recipient, spender/router and fee.
6. Require the connected wallet to sign. Do not submit or broadcast unless the user explicitly approves that exact transaction.
7. Add tests for reverts, thin liquidity, price movement, stale quotes, wrong chain, insufficient balances, allowance edge cases, duplicate requests and post-trade receipt verification.

## RPC operational note

The default PublicNode RPC is a shared, rate-limited, best-effort endpoint. Configure a reliable public or privately operated HTTPS read endpoint for production usage. Any `VITE_` environment value is included in browser assets; never place API secrets or private credentials in `VITE_ETHEREUM_RPC_URL`.

This work does not modify the deployed BALMZ token or vesting contracts, move user funds, or change production wallet data.
