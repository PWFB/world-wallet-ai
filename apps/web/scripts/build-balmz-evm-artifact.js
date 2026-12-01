import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import solc from "solc";

const webRoot = process.cwd();
const repoRoot = path.resolve(webRoot, "../..");
const contractsRoot = path.join(repoRoot, "contracts", "contracts");
const sources = {
  "contracts/BalmzToken.sol": {
    content: fs.readFileSync(path.join(contractsRoot, "BalmzToken.sol"), "utf8"),
  },
  "contracts/BalmzReserveVesting.sol": {
    content: fs.readFileSync(path.join(contractsRoot, "BalmzReserveVesting.sol"), "utf8"),
  },
};
const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: false, runs: 200 },
    outputSelection: {
      "*": { "*": ["abi", "evm.bytecode.object", "metadata"] },
    },
  },
};

function findImports(importPath) {
  const candidates = [
    path.join(webRoot, "node_modules", importPath),
    path.join(contractsRoot, importPath),
    path.join(contractsRoot, path.basename(importPath)),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { contents: fs.readFileSync(candidate, "utf8") };
    }
  }
  return { error: "Unable to resolve reviewed BALMZ compiler import: " + importPath };
}

const compiled = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
const errors = (compiled.errors || []).filter(item => item.severity === "error");
if (errors.length) {
  throw new Error(errors.map(item => item.formattedMessage).join("\n"));
}
const artifact = compiled.contracts?.["contracts/BalmzToken.sol"]?.BalmzToken;
if (!artifact?.abi || !artifact?.evm?.bytecode?.object) {
  throw new Error("Solidity compiler did not produce the BALMZ token deployment artifact.");
}
const bytecode = "0x" + artifact.evm.bytecode.object;
const sourceHash = crypto.createHash("sha256")
  .update(sources["contracts/BalmzToken.sol"].content)
  .update(sources["contracts/BalmzReserveVesting.sol"].content)
  .digest("hex");
const outputDir = path.join(webRoot, "public", "balmz-deployment");
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "BalmzToken.json"), JSON.stringify({
  contractName: "BalmzToken",
  compiler: solc.version(),
  sourceHash,
  abi: artifact.abi,
  bytecode,
}, null, 2) + "\n");
console.log("Built BALMZ wallet deployment artifact from repository Solidity sources.");
console.log("Compiler:", solc.version());
console.log("Source SHA-256:", sourceHash);
