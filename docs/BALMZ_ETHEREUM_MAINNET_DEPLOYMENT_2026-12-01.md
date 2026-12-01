# BALMZ Ethereum Mainnet Deployment Evidence

Recorded: 2026-12-01  
Repository: `PWFB/world-wallet-ai`

## Confirmed deployment

- Network: Ethereum Mainnet (chain ID 1)
- Token: [BALMZ Token](https://routescan.io/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40?chainid=1)
- Token contract: `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40`
- Deployment transaction: [`0x3870987a8ad5dbdd4c18ada299ff6f91f11684792e3ada34c1c45fd78467d4e0`](https://routescan.io/tx/0x3870987a8ad5dbdd4c18ada299ff6f91f11684792e3ada34c1c45fd78467d4e0?chainid=1)
- Block: 26536127
- Deployer: `0xBbDb482aE0895e496676eC84501d2945a404FF2C`
- Receipt status: successful; 2 confirmations were awaited
- Gas used: 1,691,066

## On-chain supply and reserve checks

| Item | Observed |
|---|---:|
| Total supply | 11,000,000,000 BALMZ |
| Deployer liquid balance | 10,000,000,000 BALMZ |
| Reserve vesting balance | 1,000,000,000 BALMZ |
| Reserve released | 0 BALMZ |

Reserve vesting contract: `0xF3B2D104138f5087B1CB3cdc56688cD13994E896`

The vesting contract bytecode exists, its token reference equals the token contract, its immutable beneficiary equals the approved deployer, its allocation is 1B BALMZ, and it holds the full 1B BALMZ.

- Start: 2026-12-01 15:21:59 UTC
- Cliff: 2027-12-01 15:21:59 UTC (365 days)
- Vesting end: 2030-11-30 15:21:59 UTC (1,095 days after the cliff)
- Released: 0 BALMZ

The reserve is included in Ethereum's 11B total and must not be added again to the 31B cross-chain allocation.

## Source verification

Sourcify verification completed with `exact_match` for both creation and runtime bytecode at 2026-12-01 15:47:56 UTC.

- [Sourcify verification record](https://sourcify.dev/server/v2/verify/d9f906a7-1ae1-43c0-93f3-9f1c8a827809)
- [Routescan contract page](https://routescan.io/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40?chainid=1)
- [Blockscout contract page](https://eth.blockscout.com/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40)

Etherscan source submission was rate-limited by its daily submission limit. Sourcify created Routescan and Blockscout verification jobs; their final external statuses still need to be checked. The reserve vesting contract source has not yet been separately submitted for verification.

## World Wallet AI backend configuration

When the backend service is available, set the public contract address as the backend environment variable:

```env
WORLD_WALLET_BALMZ_ETH_CONTRACT=0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40
```

Do not set this variable to the reserve vesting address. Do not hardcode RPC credentials or private keys. The current frontend reads the BALMZ network contract registry from the authenticated `/api/v1/tokens` endpoint; the backend must be redeployed with the reviewed environment value before the app can show this contract as an active registered token. Render is currently unavailable/suspended, so this runtime configuration and live wallet UI confirmation are still pending.

## Remaining production gates

- BNB Chain Mainnet deployment and independent verification: pending.
- Solana Mainnet mint and independent verification: pending.
- Independent second-RPC evidence and block hash: pending.
- Separate Sourcify verification of the reserve vesting contract: pending.
- External Routescan/Blockscout verification job status checks: pending.
- Global 31B reconciliation: partial deployment, not complete.
- Presale payment/delivery, liquidity, listing, and public launch: remain closed pending all release gates and explicit approval.

This record is evidence of the Ethereum deployment only. It is not an audit, a proof of treasury ownership beyond the recorded immutable beneficiary, a global supply reconciliation, or authorization to open the presale.
