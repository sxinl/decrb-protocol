import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { JsonRpcProvider } from "ethers";

const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const output = resolve(process.env.METRICS_OUTPUT ?? "experiments/results/chain-metrics.jsonl");
const intervalMs = Number(process.env.METRICS_INTERVAL_MS ?? "2000");
const provider = new JsonRpcProvider(rpcUrl);

await mkdir(dirname(output), { recursive: true });
let previousBlock = await provider.getBlockNumber();
let previousTime = Date.now();
console.log(`Collecting QBFT metrics from ${rpcUrl} into ${output}`);

for (;;) {
  await new Promise((resolvePromise) => setTimeout(resolvePromise, intervalMs));
  const blockNumber = await provider.getBlockNumber();
  const now = Date.now();
  const block = await provider.getBlock(blockNumber);
  const row = {
    timestamp: new Date(now).toISOString(),
    blockNumber,
    blocksPerSecond: (blockNumber - previousBlock) / ((now - previousTime) / 1000),
    gasUsed: block?.gasUsed.toString() ?? null,
    transactions: block?.transactions.length ?? null,
  };
  await appendFile(output, `${JSON.stringify(row)}\n`);
  previousBlock = blockNumber;
  previousTime = now;
}
