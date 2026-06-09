import assert from "node:assert/strict";
import test from "node:test";

import {
  DeterministicVse,
  buildMerkleTree,
  createResearchRdt,
  encodeReedSolomon,
  hashObject,
  sha256Hex,
  verifyMerkleProof,
  verifyResearchRdt,
  type Hex,
  type TaskGraph,
} from "../../packages/shared/src/index.ts";

const digest = (label: string): Hex => sha256Hex(label);

test("software-only DEC-RB -> PoTC -> PoSE-Lite flow", () => {
  const resource = new TextEncoder().encode("model-and-dataset-bundle");
  const encoded = encodeReedSolomon(resource, 6, 4);
  const shardRoots = encoded.shards.map(sha256Hex);
  const bundleRoot = buildMerkleTree(shardRoots).root;
  const taskId = digest("task-001");
  const teeId = digest("tee-001");
  const rveId = digest("rve-001");
  const refsRoot = digest("refs-root");
  const rdt = createResearchRdt(
    { taskId, teeId, refsRoot, hBundle: bundleRoot, n: 6, k: 4 },
    [{ id: rveId, key: "rve-key", registryIndex: 0 }],
    1,
  );
  assert.equal(verifyResearchRdt(rdt, new Map([[rveId, "rve-key"]]), 1), true);

  const graph: TaskGraph = {
    version: 1,
    nodes: [
      { id: "digest", op: "Hash", inputs: ["input"], critical: true },
      { id: "result", op: "Concat", inputs: ["digest", "input"] },
    ],
    outputs: ["result"],
  };
  const vse = new DeterministicVse();
  const execution = vse.execute(
    graph,
    new Map([["input", resource]]),
    {
      taskId,
      teeId,
      vseId: digest("vse-v1"),
      leaseId: digest("lease-001"),
      graphRoot: hashObject(graph),
      refsRoot,
      inputCommit: digest("input-commit"),
      resourceToken: rdt,
      epoch: 1n,
      signingKey: "tee-key",
    },
  );
  const challenge = [0, 1];
  for (const index of challenge) {
    const opening = vse.opening(execution, index);
    assert.equal(
      verifyMerkleProof(opening.eventHash, opening.merkleProof, execution.commitment.tl1Root),
      true,
    );
  }
  assert.equal(execution.commitment.traceLength, 2);
  assert.notEqual(execution.commitment.outCommit, digest("empty"));
});
