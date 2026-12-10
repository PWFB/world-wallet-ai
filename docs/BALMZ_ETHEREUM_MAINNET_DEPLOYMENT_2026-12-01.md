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

## Source verification and explorer results

Sourcify completed exact-match verification for both contracts:

| Contract | Sourcify | Routescan | Blockscout |
|---|---|---|---|
| BALMZ token | Exact match (creation and runtime) | **Pass - Verified** | Fail - Unable to verify |
| Reserve vesting | Exact match (creation and runtime) | **Pass - Verified** | Fail - Unable to verify |

Verification records:
- Token Sourcify job: `d9f906a7-1ae1-43c0-93f3-9f1c8a827809`, completed 2026-12-01 15:47:56 UTC
- Reserve vesting Sourcify job: `fcaa94dc-470b-4959-80a7-43587cc54420`, completed 2026-12-01 16:23:48 UTC
- [Token on Routescan](https://routescan.io/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40?chainid=1)
- [Reserve vesting on Routescan](https://routescan.io/address/0xF3B2D104138f5087B1CB3cdc56688cD13994E896?chainid=1)
- [Token on Blockscout](https://eth.blockscout.com/address/0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40)
- [Reserve vesting on Blockscout](https://eth.blockscout.com/address/0xF3B2D104138f5087B1CB3cdc56688cD13994E896)

Etherscan source submissions were rate-limited by its daily submission limit. The Blockscout jobs returned `Fail - Unable to verify`; this is recorded as an explorer-specific failure and is not represented as a successful Blockscout verification. Sourcify and Routescan both report successful exact-match/verified results for each contract.

## World Wallet AI backend configuration

When the backend service is available, set the public contract address as the backend environment variable:

```env
WORLD_WALLET_BALMZ_ETH_CONTRACT=0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40
```

Do not set this variable to the reserve vesting address. Do not hardcode RPC credentials or private keys. The current frontend reads the BALMZ network contract registry from the authenticated `/api/v1/tokens` endpoint; the backend must be redeployed with the reviewed environment value before the app can show this contract as an active registered token. Render runtime configuration and live wallet UI confirmation remain pending.

## Remaining production gates

- BNB Chain Mainnet deployment and independent verification: pending.
- Solana Mainnet mint and independent verification: pending.
- Independent second-provider contract-state comparison: completed with Alchemy matching PublicNode at block 26547827; dRPC remains block-only corroboration.
- Global 31B reconciliation: partial deployment, not complete.
- Presale payment/delivery, liquidity, listing, and public launch: remain closed pending all release gates and explicit approval.

This record is evidence of the Ethereum deployment only. It is not an audit, a proof of treasury ownership beyond the recorded immutable beneficiary, a global supply reconciliation, or authorization to open the presale.

## Independent Ethereum Mainnet RPC Evidence — 2026-12-03

Read-only verification performed against Ethereum Mainnet.

### Block corroboration

- Chain ID: 1
- Block number: 26547827
- Block hash: `0x01357d5a2121b0f9be5038c8acea0662a9b0e2205c7c56632a51b8140a2da074`
- Primary RPC: PublicNode
- Second RPC: dRPC
- Result: Both providers returned the same chain ID, block number and block hash.

### PublicNode contract-state results

Token: `0x62c857A4cDEB5b243B35Df2A072C3cC18B5d4f40`

Reserve vesting contract: `0xF3B2D104138f5087B1CB3cdc56688cD13994E896`

- Token bytecode: 4,348 bytes
- Vesting bytecode: 2,227 bytes
- Total supply: 11,000,000,000 BALMZ
- Deployer balance: 10,000,000,000 BALMZ
- Reserve balance: 1,000,000,000 BALMZ
- Released reserve: 0 BALMZ
- Vesting token reference: matches the deployed token
- Vesting beneficiary: matches the recorded beneficiary
- Vesting start: 2026-12-01T15:21:59Z
- Cliff: 2027-12-01T15:21:59Z
- Vesting end: 2030-11-30T15:21:59Z
- Total vesting allocation: 1,000,000,000 BALMZ

### Independent Alchemy contract-state corroboration

A separate read-only check used the Alchemy Ethereum Mainnet RPC at the same block (26547827). The API key was supplied through the Vercel Production environment; the check explicitly removed any inherited shell value before invoking the environment runner, and the key was absent from the local `.env.local` file.

Alchemy returned:
- Chain ID: 1
- Block number: 26547827
- Block hash: `0x01357d5a2121b0f9be5038c8acea0662a9b0e2205c7c56632a51b8140a2da074`
- Token bytecode: 4,348 bytes
- Vesting bytecode: 2,227 bytes
- Total supply (raw 18-decimal units): `11000000000000000000000000000` (11,000,000,000 BALMZ)
- Deployer balance (raw 18-decimal units): `10000000000000000000000000000` (10,000,000,000 BALMZ)
- Reserve balance (raw 18-decimal units): `1000000000000000000000000000` (1,000,000,000 BALMZ)

The Alchemy values match PublicNode at the same block for chain identity, block hash, bytecode sizes, total supply, deployer balance, and reserve balance. This closes the independent second-provider contract-state comparison for the recorded Ethereum snapshot. It does not constitute an audit or prove any other chain's supply.

### Verification limitations

- dRPC independently corroborated chain ID, block number, and block hash; its public endpoint rate-limited historical contract-state queries, so it remains block-only corroboration.
- Ankr required an API key; it was not used for this comparison.
- LlamaRPC returned HTTP 525.
- Sourcify exact-match and Routescan verification results are recorded in the deployment manifest; they were not resubmitted during this check.
- Blockscout verification failures and the Etherscan submission rate limit remain as previously recorded.

This evidence records read-only observations. It is not a security audit, proof of global cross-chain supply reconciliation, or authorization to release reserve tokens, open presale, or initiate another deployment.
