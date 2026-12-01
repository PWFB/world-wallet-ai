#!/usr/bin/env node
"use strict";

// Creates a deterministic integrity manifest from Hardhat's actual build output.
// It never deploys, signs, broadcasts, or reads wallet credentials.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const artifactsRoot = path.join(root, "artifacts");
const buildInfoRoot = path.join(artifactsRoot, "build-info");
const targets = [
  { source: "contracts/BalmzToken.sol", name: "BalmzToken" },
  { source: "contracts/BalmzReserveVesting.sol", name: "BalmzReserveVesting" },
];

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function stableJson(value) {
  return JSON.stringify(value, Object.keys(value).sort());
}

function fail(message) {
  console.error("BALMZ artifact manifest failed:", message);
  process.exit(1);
}

if (!fs.existsSync(buildInfoRoot)) {
  fail("Hardhat build-info is missing. Run npm run compile first.");
}

const buildInfoFiles = fs.readdirSync(buildInfoRoot)
  .filter((file) => file.endsWith(".json"))
  .sort();

const compiled = [];
const sourceHashes = new Map();

for (const target of targets) {
  const artifactPath = path.join(artifactsRoot, target.source, target.name + ".json");
  if (!fs.existsSync(artifactPath)) fail("Missing compiled artifact: " + target.name);

  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  if (!artifact.abi || !artifact.bytecode || artifact.bytecode === "0x") {
    fail("Artifact is incomplete: " + target.name);
  }
  if (Object.keys(artifact.linkReferences || {}).length !== 0 ||
      Object.keys(artifact.deployedLinkReferences || {}).length !== 0) {
    fail("Linked libraries are not permitted in this release artifact: " + target.name);
  }

  const matchingBuild = buildInfoFiles.map((file) => ({
    file,
    info: JSON.parse(fs.readFileSync(path.join(buildInfoRoot, file), "utf8")),
  })).find(({ info }) =>
    info.output?.contracts?.[target.source]?.[target.name] &&
    info.output.contracts[target.source][target.name].evm?.bytecode?.object
  );
  if (!matchingBuild) fail("Could not associate artifact with compiler build-info: " + target.name);

  const { info } = matchingBuild;
  if (info.solcVersion !== "0.8.24" || !String(info.solcLongVersion || "").startsWith("0.8.24+")) {
    fail("Expected exact Solidity 0.8.24 compiler; found " + info.solcLongVersion);
  }

  for (const [sourceName, source] of Object.entries(info.input.sources || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (typeof source.content !== "string") fail("Compiler input is missing source contents: " + sourceName);
    sourceHashes.set(sourceName, sha256(source.content));
  }

  const outputContract = info.output.contracts[target.source][target.name];
  const compiledBytecode = "0x" + outputContract.evm.bytecode.object;
  if (compiledBytecode.toLowerCase() !== artifact.bytecode.toLowerCase()) {
    fail("Artifact bytecode does not match its compiler build-info: " + target.name);
  }

  compiled.push({
    contract: target.name,
    source: target.source,
    compiler: info.solcLongVersion,
    abiSha256: sha256(JSON.stringify(artifact.abi)),
    creationBytecodeSha256: sha256(Buffer.from(artifact.bytecode.slice(2), "hex")),
    deployedBytecodeSha256: sha256(Buffer.from(artifact.deployedBytecode.slice(2), "hex")),
    creationBytecodeBytes: (artifact.bytecode.length - 2) / 2,
    constructorInputs: (artifact.abi.find((entry) => entry.type === "constructor")?.inputs || []).length,
    linkedLibraries: false,
  });
}

const manifest = {
  schemaVersion: 1,
  purpose: "BALMZ EVM release artifact integrity record; not deployment authorization",
  compiler: "solc 0.8.24",
  settings: {
    optimizer: { enabled: false, runs: 200 },
    evmVersion: "shanghai",
    metadata: { bytecodeHash: "ipfs", appendCBOR: true },
  },
  sourceFiles: Object.fromEntries([...sourceHashes.entries()].sort(([a], [b]) => a.localeCompare(b))),
  contracts: compiled,
};

const outputPath = path.resolve(process.argv[2] || path.join(artifactsRoot, "balmz-release-manifest.json"));
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2) + "\n", { flag: "w" });
console.log("BALMZ artifact integrity manifest written:", path.relative(root, outputPath));
console.log("Compiler:", manifest.compiler);
for (const item of compiled) {
  console.log(item.contract + " creation bytecode SHA-256:", item.creationBytecodeSha256);
}
console.log("No wallet, RPC, signing, or deployment action was performed.");
