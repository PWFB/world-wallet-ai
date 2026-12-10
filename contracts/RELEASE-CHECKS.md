# BALMZ EVM release checks

The GitHub Actions workflow `.github/workflows/balmz-evm-release.yml` is the reproducible test and artifact-generation gate for the EVM token contracts and browser wallet deployment helper.

## What the workflow verifies

- Runs the Hardhat contract test suite in the Ethereum-mode and BNB-mode configurations.
- Compiles the pinned Solidity sources and creates the SHA-256 artifact integrity manifest.
- Uploads the token, reserve-vesting, build-info, and manifest outputs as a short-lived GitHub Actions artifact.
- Runs the web deployment-helper regression tests.

## What it does not do

The workflow does not connect to a production RPC, request a wallet signature, deploy a contract, broadcast a transaction, transfer funds, or enable the presale. Artifact generation is not proof of a production deployment.

Production release still requires independent review of the generated artifacts, verified deployer and treasury ownership, explicit owner approval for any wallet transaction, and separate chain-specific verification after deployment.
