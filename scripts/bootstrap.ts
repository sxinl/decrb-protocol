import { readFile, writeFile, mkdir } from "node:fs/promises";

import { registryAbi, type Hex } from "../packages/shared/src/index.ts";
import {
  Contract,
  JsonRpcProvider,
  NonceManager,
  Wallet,
  encodeBytes32String,
  parseEther,
} from "ethers";

interface GeneratedAccounts {
  accounts: Array<{ role: string; privateKey: string; address: string }>;
}

const id = (value: string): Hex => encodeBytes32String(value).slice(0, 66) as Hex;

async function main(): Promise<void> {
  const accounts = JSON.parse(await readFile("config/generated-accounts.json", "utf8")) as GeneratedAccounts;
  const addresses = JSON.parse(await readFile("config/contract-addresses.json", "utf8")) as {
    registry: string;
    verifier: string;
    chainId: number;
  };
  const byRole = new Map(accounts.accounts.map((account) => [account.role, account]));
  const provider = new JsonRpcProvider(process.env.RPC_URL ?? "http://127.0.0.1:8545", addresses.chainId);
  const deployer = new NonceManager(new Wallet(byRole.get("deployer")!.privateKey, provider));
  const registry = new Contract(addresses.registry, registryAbi, deployer);

  const vseId = id("vse_v1");
  await (await registry.registerVSE(vseId, id("mrenclave_vse"), [id("Hash"), id("Concat"), id("Linear")], id("semantics"), id("int8"), addresses.verifier)).wait();
  await (await registry.activate(1, vseId)).wait();

  const teeWallet = new Wallet(byRole.get("tee")!.privateKey, provider);
  const teeRegistry = new Contract(addresses.registry, registryAbi, teeWallet);
  const teeId = id("tee_0");
  await (await teeRegistry.registerTEE(teeId, id("mrenclave_tee"), id("pk_att"), vseId, id("operator_b"), { value: parseEther("0.02") })).wait();
  await (await registry.activate(0, teeId)).wait();

  const rveIds: Hex[] = [];
  for (const [index, role] of ["rve0", "rve1", "rve2"].entries()) {
    const wallet = new Wallet(byRole.get(role)!.privateKey, provider);
    const entityRegistry = new Contract(addresses.registry, registryAbi, wallet);
    const rveId = id(`rve_${index}`);
    await (await entityRegistry.registerRVE(rveId, "0x1234", "0xabcd", id("operator_a"), id("cpu"), { value: parseEther("0.02") })).wait();
    await (await registry.activate(2, rveId)).wait();
    rveIds.push(rveId);
  }

  const auditorIds: Hex[] = [];
  for (const [index, role] of ["auditor0", "auditor1", "auditor2"].entries()) {
    const wallet = new Wallet(byRole.get(role)!.privateKey, provider);
    const entityRegistry = new Contract(addresses.registry, registryAbi, wallet);
    const auditorId = id(`audit_${index}`);
    await (await entityRegistry.registerAuditor(auditorId, id("operator_c"), "0x7777", { value: parseEther("0.02") })).wait();
    await (await registry.activate(3, auditorId)).wait();
    auditorIds.push(auditorId);
  }

  await mkdir("runtime-data", { recursive: true });
  await writeFile("runtime-data/bootstrap.json", `${JSON.stringify({ vseId, teeId, rveIds, auditorIds }, null, 2)}\n`);
  console.log(JSON.stringify({ vseId, teeId, rveIds, auditorIds }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
