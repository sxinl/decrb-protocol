import {
  DeterministicVse,
  buildMerkleTree,
  createResearchRdt,
  encodeReedSolomon,
  hashObject,
  sha256Hex,
  type Hex,
  type TaskGraph,
} from "../../packages/shared/src/index.ts";

const hash = (value: string): Hex => sha256Hex(value);
const resource = new TextEncoder().encode("random-rve demo resource");
const encoded = encodeReedSolomon(resource, 6, 4);
const bundleRoot = buildMerkleTree(encoded.shards.map(sha256Hex)).root;
const taskId = hash("demo-task");
const teeId = hash("demo-tee");
const rdt = createResearchRdt(
  {
    taskId,
    teeId,
    refsRoot: hash("demo-refs"),
    hBundle: bundleRoot,
    n: 6,
    k: 4,
  },
  [{ id: hash("demo-rve"), key: "demo-key", registryIndex: 0 }],
  1,
);
const graph: TaskGraph = {
  version: 1,
  nodes: [
    { id: "digest", op: "Hash", inputs: ["input"], critical: true },
    { id: "output", op: "Concat", inputs: ["digest", "input"] },
  ],
  outputs: ["output"],
};
const execution = new DeterministicVse().execute(
  graph,
  new Map([["input", resource]]),
  {
    taskId,
    teeId,
    vseId: hash("vse-v1"),
    leaseId: hash("lease"),
    graphRoot: hashObject(graph),
    refsRoot: rdt.refsRoot,
    inputCommit: hash("input"),
    resourceToken: rdt,
    epoch: 1n,
    signingKey: "tee-key",
  },
);
console.log(JSON.stringify({ rdt, commitment: execution.commitment }, null, 2));
