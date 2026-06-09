#!/usr/bin/env node
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { loadContractAddresses, parseSecurityProfile, taskAbi } from "../packages/shared/src/index.ts";
import { Contract, JsonRpcProvider } from "ethers";

const root = resolve(".");
const tsxCli = resolve("node_modules/tsx/dist/cli.mjs");
const hardhatCli = resolve("node_modules/hardhat/internal/cli/cli.js");
const children: ChildProcess[] = [];

function start(
  name: string,
  script: string,
  args: string[] = [],
  env: NodeJS.ProcessEnv = {},
  cwd = root,
): ChildProcess {
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  child.stdout?.on("data", (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr?.on("data", (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  child.once("exit", (code) => {
    if (code && code !== 0) console.error(`[${name}] exited with code ${code}`);
  });
  return child;
}

async function run(
  name: string,
  script: string,
  args: string[] = [],
  env: NodeJS.ProcessEnv = {},
  cwd = root,
): Promise<string> {
  return new Promise((accept, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      const text = String(chunk);
      stdout += text;
      process.stdout.write(`[${name}] ${text}`);
    });
    child.stderr.on("data", (chunk) => {
      const text = String(chunk);
      stderr += text;
      process.stderr.write(`[${name}] ${text}`);
    });
    child.once("exit", (code) => {
      if (code === 0) accept(stdout);
      else reject(new Error(`${name} exited with ${code}: ${stderr}`));
    });
  });
}

async function waitFor(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Service is still starting.
    }
    await new Promise((accept) => setTimeout(accept, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForRpc(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      if (response.ok) return;
    } catch {
      // Chain is still starting.
    }
    await new Promise((accept) => setTimeout(accept, 250));
  }
  throw new Error(`Timed out waiting for RPC ${url}`);
}

async function stopAll(): Promise<void> {
  for (const child of children.reverse()) {
    if (!child.killed) child.kill();
  }
  await new Promise((accept) => setTimeout(accept, 500));
}

async function main(): Promise<void> {
  const profile = parseSecurityProfile(process.argv[2]);
  const rpcUrl = "http://127.0.0.1:18545";
  const providerUrl = "http://127.0.0.1:19100";
  const teeUrl = "http://127.0.0.1:19200";
  const runtimePath = resolve("runtime-data/rdt-package.json");
  const addressesPath = resolve("config/contract-addresses.json");

  await run("network-config", tsxCli, ["scripts/generate-network.ts"]);
  const accounts = JSON.parse(await readFile(resolve("config/generated-accounts.json"), "utf8")) as {
    accounts: Array<{ role: string; privateKey: string }>;
  };
  const key = (role: string): string => {
    const account = accounts.accounts.find((candidate) => candidate.role === role);
    if (!account) throw new Error(`Missing generated account ${role}`);
    return account.privateKey;
  };
  start("chain", hardhatCli, ["node", "--hostname", "127.0.0.1", "--port", "18545"], {}, resolve("contracts"));
  await waitForRpc(rpcUrl);
  await run(
    "deploy",
    hardhatCli,
    ["run", "scripts/deploy.ts", "--network", "localhost"],
    { RPC_URL: rpcUrl, PRIVATE_KEY: key("deployer") },
    resolve("contracts"),
  );
  await run("bootstrap", tsxCli, ["scripts/bootstrap.ts"], { RPC_URL: rpcUrl });

  start("provider", tsxCli, ["nodes/resource-provider/src/main.ts"], {
    RESOURCE_STORAGE: resolve("runtime-data/resources"),
    RESOURCE_PORT: "19100",
    RESOURCE_FILE: resolve("config/demo-resource.txt"),
    RESOURCE_SID: "demo-resource",
    RESOURCE_VERSION: "v1",
  });
  await waitFor(`${providerUrl}/health`);
  const descriptor = JSON.parse(
    await readFile(resolve("runtime-data/resources/demo-resource/v1/descriptor.json"), "utf8"),
  ) as { refsRoot: string };

  const common = {
    RPC_URL: rpcUrl,
    CONTRACT_ADDRESSES_PATH: addressesPath,
    REFS_ROOT: descriptor.refsRoot,
  };

  start("controller", tsxCli, ["scripts/protocol-controller.ts", "watch"], {
    ...common,
    PRIVATE_KEY: key("deployer"),
    RESULT_URI: `ipfs://local-${profile}-result`,
  });
  for (let index = 0; index < 3; index += 1) {
    start(`rve-${index}`, tsxCli, ["nodes/rve/src/main.ts"], {
      ...common,
      PRIVATE_KEY: key(`rve${index}`),
      RVE_ID: `0x${Buffer.from(`rve_${index}`).toString("hex").padEnd(64, "0")}`,
      RVE_REGISTRY_INDEX: String(index),
      RVE_REGISTRY_SIZE: "3",
      RESOURCE_PROVIDER_URL: providerUrl,
      RESOURCE_SID: "demo-resource",
      RESOURCE_VERSION: "v1",
      RDT_OUTPUT_PATH: runtimePath,
    });
  }
  start("tee", tsxCli, ["nodes/tee-e/src/main.ts"], {
    ...common,
    PRIVATE_KEY: key("tee"),
    TEE_ID: `0x${Buffer.from("tee_0").toString("hex").padEnd(64, "0")}`,
    VSE_ID: `0x${Buffer.from("vse_v1").toString("hex").padEnd(64, "0")}`,
    TEE_OPENING_PORT: "19200",
    RDT_PATH: runtimePath,
    TASK_GRAPH_PATH: resolve("config/sample-task.json"),
  });
  await waitFor(`${teeUrl}/health`);
  if (profile !== "basic") {
    start("auditor", tsxCli, ["nodes/audit-verifier/src/main.ts"], {
      ...common,
      PRIVATE_KEY: key("auditor0"),
      AUDITOR_ID: `0x${Buffer.from("audit_0").toString("hex").padEnd(64, "0")}`,
      TEE_OPENING_URL: teeUrl,
      AUTO_AGGREGATE: "1",
    });
  }

  await new Promise((accept) => setTimeout(accept, 1_500));
  const requesterOutput = await run(
    "requester",
    tsxCli,
    [
      "nodes/requester/src/main.ts",
      "submit-task",
      resolve("config/sample-task.json"),
      descriptor.refsRoot,
      profile,
    ],
    {
      ...common,
      PRIVATE_KEY: key("requester"),
      SECURITY_PROFILE: profile,
      MIN_RVE_SIGNERS: "1",
      MIN_AUDITORS: profile === "basic" ? "0" : "1",
    },
  );
  const taskId = requesterOutput.match(/"taskId":"(0x[0-9a-fA-F]{64})"/)?.[1];
  if (!taskId) throw new Error("Requester output did not contain taskId");

  const addresses = await loadContractAddresses(addressesPath);
  const task = new Contract(addresses.task, taskAbi, new JsonRpcProvider(rpcUrl, addresses.chainId));
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const status = Number(await task.getTaskStatus(taskId));
    if (status === 9) {
      console.log(JSON.stringify({ event: "lab-complete", profile, taskId, status: "Completed" }));
      return;
    }
    if (status === 8 || status === 10) {
      throw new Error(`Task entered terminal failure status ${status}`);
    }
    await new Promise((accept) => setTimeout(accept, 500));
  }
  throw new Error(`Task ${taskId} did not complete within 90 seconds`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(stopAll);
