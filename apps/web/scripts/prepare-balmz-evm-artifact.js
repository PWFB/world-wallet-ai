#!/usr/bin/env node
"use strict";

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(webRoot, "../..");
const contractsRoot = path.join(repoRoot, "contracts");
const sourceArtifact = path.join(contractsRoot, "artifacts/contracts/BalmzToken.sol/BalmzToken.json");
const outputDir = path.join(webRoot, "src/generated");
const outputArtifact = path.join(outputDir, "balmz-token-artifact.json");
const force = process.argv.includes("--force");

function runNpm(args) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  execFileSync(command, args, {
    cwd: contractsRoot,
    stdio: "inherit",
    env: { ...process.env, HARDHAT_CHAIN_ID: "31337" },
  });
}

if (force || !existsSync(sourceArtifact)) {
  if (!existsSync(path.join(contractsRoot, "node_modules/hardhat/package.json"))) {
    runNpm(["ci", "--no-audit", "--no-fund"]);
  }
  runNpm(["run", "compile"]);
}

if (!existsSync(sourceArtifact)) {
  throw new Error("Compiled BALMZ Token artifact is missing. No deployment or signing action was performed.");
}

const artifact = JSON.parse(readFileSync(sourceArtifact, "utf8"));
if (!Array.isArray(artifact.abi) || typeof artifact.bytecode !== "string" ||
    !/^0x[0-9a-f]+$/i.test(artifact.bytecode) || artifact.bytecode.length < 10) {
  throw new Error("Compiled BALMZ Token artifact is incomplete.");
}
if (Object.keys(artifact.linkReferences || {}).length || Object.keys(artifact.deployedLinkReferences || {}).length) {
  throw new Error("Linked libraries are not permitted in the BALMZ deployment artifact.");
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(outputArtifact, JSON.stringify({ abi: artifact.abi, bytecode: artifact.bytecode }) + "\n");
console.log("Prepared browser deployment artifact:", path.relative(repoRoot, outputArtifact));
console.log("This build step only compiles source. It does not connect a wallet, sign, deploy or broadcast.");
