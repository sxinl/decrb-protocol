import { readFile } from "node:fs/promises";

import { registryAbi, taskAbi, type Hex } from "../packages/shared/src/index.ts";
import { Contract, JsonRpcProvider, Wallet, encodeBytes32String } from "ethers";

interface GeneratedAccounts {
  accounts: Array<{ role: string; privateKey: string }>;
}

async function ownerWallet(provider: JsonRpcProvider): Promise<Wallet> {
  if (process.env.PRIVATE_KEY_FILE) {
    return new Wallet((await readFile(process.env.PRIVATE_KEY_FILE, "utf8")).trim(), provider);
  }
  const accounts = JSON.parse(await readFile("config/generated-accounts.json", "utf8")) as GeneratedAccounts;
  const deployer = accounts.accounts.find((account) => account.role === "deployer");
  if (!deployer) throw new Error("generated deployer account not found");
  return new Wallet(process.env.PRIVATE_KEY ?? deployer.privateKey, provider);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (!command) {
    console.log("Usage: npm run admin -- <assign|challenge|finalize|status> <taskId> [value]");
    console.log("       npm run admin -- activate <tee|vse|rve|auditor> <entityId>");
    return;
  }
  const addresses = JSON.parse(await readFile("config/contract-addresses.json", "utf8")) as {
    task: string;
    registry: string;
    chainId: number;
  };
  const provider = new JsonRpcProvider(process.env.RPC_URL ?? "http://127.0.0.1:8545", addresses.chainId);
  const signer = await ownerWallet(provider);
  if (command === "activate") {
    const kinds: Record<string, number> = { tee: 0, vse: 1, rve: 2, auditor: 3 };
    const kind = kinds[process.argv[3] ?? ""];
    const entityId = process.argv[4] as Hex | undefined;
    if (kind === undefined || !entityId) {
      throw new Error("Usage: npm run admin -- activate <tee|vse|rve|auditor> <entityId>");
    }
    const registry = new Contract(addresses.registry, registryAbi, signer);
    await (await registry.activate(kind, entityId)).wait();
    console.log(`activated ${process.argv[3]} ${entityId}`);
    return;
  }
  const taskId = process.argv[3] as Hex | undefined;
  if (!taskId) throw new Error(`${command} requires taskId`);
  const task = new Contract(addresses.task, taskAbi, signer);
  if (command === "assign") {
    await (await task.assignExecutor(taskId, encodeBytes32String(process.argv[4] ?? "admin-seed"))).wait();
  } else if (command === "challenge") {
    await (await task.generateChallenge(taskId, encodeBytes32String(process.argv[4] ?? "beacon"))).wait();
  } else if (command === "finalize") {
    await (await task.finalizeResult(taskId, process.argv[4] ?? "ipfs://demo-result")).wait();
  } else if (command === "status") {
    console.log(String(await task.getTaskStatus(taskId)));
    return;
  } else {
    throw new Error(`unknown command: ${command}`);
  }
  console.log(`${command} completed for ${taskId}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
