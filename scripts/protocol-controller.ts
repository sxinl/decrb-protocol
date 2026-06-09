#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { loadContractAddresses, taskAbi, type Hex } from "../packages/shared/src/index.ts";
import { Contract, JsonRpcProvider, NonceManager, Wallet, encodeBytes32String } from "ethers";

const STATUS = {
  Submitted: 1,
  TraceCommitted: 4,
  Accepted: 7,
  Completed: 9,
} as const;

async function privateKey(): Promise<string> {
  if (process.env.PRIVATE_KEY_FILE) {
    return (await readFile(process.env.PRIVATE_KEY_FILE, "utf8")).trim();
  }
  if (process.env.PRIVATE_KEY) return process.env.PRIVATE_KEY;
  const accounts = JSON.parse(await readFile("config/generated-accounts.json", "utf8")) as {
    accounts: Array<{ role: string; privateKey: string }>;
  };
  const deployer = accounts.accounts.find((account) => account.role === "deployer");
  if (!deployer) throw new Error("No controller key configured");
  return deployer.privateKey;
}

async function main(): Promise<void> {
  const addresses = await loadContractAddresses(
    process.env.CONTRACT_ADDRESSES_PATH ?? "config/contract-addresses.json",
  );
  const provider = new JsonRpcProvider(process.env.RPC_URL ?? "http://127.0.0.1:8545", addresses.chainId);
  const controllerSigner = new NonceManager(new Wallet(await privateKey(), provider));
  const task = new Contract(
    addresses.task,
    taskAbi,
    controllerSigner,
  );
  const resultUri = process.env.RESULT_URI ?? "ipfs://decrb-debug-result";
  const queues = new Map<Hex, Promise<void>>();

  const advance = async (taskId: Hex): Promise<void> => {
    const status = Number(await task.getTaskStatus(taskId));
    if (status === STATUS.Submitted) {
      const seed = encodeBytes32String((process.env.ASSIGNMENT_SEED ?? "assignment-seed").slice(0, 31));
      await (await task.assignExecutor(taskId, seed)).wait();
      console.log(JSON.stringify({ event: "assigned", taskId }));
      return;
    }
    if (status === STATUS.TraceCommitted) {
      const beacon = encodeBytes32String((process.env.CHALLENGE_BEACON ?? "challenge-beacon").slice(0, 31));
      await (await task.generateChallenge(taskId, beacon)).wait();
      console.log(JSON.stringify({ event: "challenged", taskId }));
      return;
    }
    if (status === STATUS.Accepted) {
      await (await task.finalizeResult(taskId, resultUri)).wait();
      console.log(JSON.stringify({ event: "completed", taskId, resultUri }));
      return;
    }
    console.log(JSON.stringify({ event: "waiting", taskId, status }));
  };

  const enqueue = (taskId: Hex): void => {
    const previous = queues.get(taskId) ?? Promise.resolve();
    const next = previous
      .then(() => advance(taskId))
      .catch((error) => {
        console.error(JSON.stringify({ event: "controller-error", taskId, error: String(error) }));
      });
    queues.set(taskId, next);
  };

  const command = process.argv[2] ?? "watch";
  if (command === "advance") {
    const taskId = process.argv[3] as Hex | undefined;
    if (!taskId) throw new Error("Usage: npm run controller -- advance <taskId>");
    await advance(taskId);
    return;
  }
  if (command !== "watch") throw new Error(`Unknown controller command: ${command}`);

  task.on("TaskSubmitted", async (taskId: Hex) => {
    enqueue(taskId);
  });
  task.on("TraceCommitted", async (taskId: Hex) => {
    enqueue(taskId);
  });
  task.on("TaskAccepted", async (taskId: Hex) => {
    enqueue(taskId);
  });
  console.log(JSON.stringify({ event: "controller-ready", address: await controllerSigner.getAddress() }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
