import { resolveScriptHash } from "@meshsdk/core";

import { bundledBlueprint } from "./blueprint.js";
import { createProvider, loadEnv } from "./node.js";
import { deriveScripts, fetchDeployment, fetchVault, listDeployments, verifyVault } from "./scriven.js";

// Read-only Scriven CLI; vaults are launched and driven from the web app.
//   npx tsx src/cli.ts status | vaults | verify <launchTxHash>

const ada = (lovelace: number) => `${(lovelace / 1_000_000).toFixed(2)} ADA`;

function provider() {
  const env = loadEnv({ wallet: false });
  if (!env.ok) throw new Error(`Missing configuration: ${env.missing.join(", ")}. See .env.example.`);
  return createProvider(env.env.provider);
}

function status(): void {
  if (bundledBlueprint === null) {
    console.log("No blueprint bundled. Build on-chain first: just build-on-chain");
    return;
  }
  console.log("Scriven validators in the bundled blueprint (hashes before parameters):");
  for (const v of bundledBlueprint.validators) {
    if (!v.title.endsWith(".withdraw")) continue;
    console.log(`  ${v.title.split(".")[0]!.padEnd(14)} ${resolveScriptHash(v.compiledCode, "V3")}`);
  }
  const env = loadEnv({ wallet: false });
  console.log(env.ok ? `\nChain: ${env.env.provider.kind} (${env.env.network})` : `\nTo read the chain, set: ${env.missing.join(", ")}`);
}

async function vaults(): Promise<void> {
  const p = provider();
  const listed = await listDeployments(p);
  if (listed.length === 0) console.log("No vaults launched on this network yet.");
  for (const { id, deployment } of listed) {
    const vault = await fetchVault(p, deployment);
    const state = vault ? `${ada(vault.lovelace)}, ${vault.paid.length} paid` : "closed";
    console.log(`${id}  v${deployment.version}  ${state}`);
  }
}

async function verify(launchTxHash: string): Promise<void> {
  const p = provider();
  const deployment = await fetchDeployment(p, launchTxHash);
  if (!deployment) throw new Error(`No Scriven record in tx ${launchTxHash}.`);
  const s = deriveScripts(deployment);
  console.log(`Vault ${launchTxHash} (record v${deployment.version})`);
  console.log(`  wallet ${s.walletHash}\n  vote_gate ${s.voteGateHash}\n  admin ${s.adminHash}`);
  const { ok, checks } = await verifyVault(p, deployment);
  for (const c of checks) console.log(`  ${c.ok ? "pass" : "FAIL"}  ${c.label}`);
  console.log(ok ? "All checks pass." : "Do not fund this vault.");
  if (!ok) process.exitCode = 1;
}

async function main(): Promise<void> {
  const [command, arg] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case "status":
      return status();
    case "vaults":
      return vaults();
    case "verify":
      if (!arg) throw new Error("usage: verify <launchTxHash>");
      return verify(arg);
    default:
      throw new Error(`Unknown command "${command}". Use: status | vaults | verify <launchTxHash>`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
