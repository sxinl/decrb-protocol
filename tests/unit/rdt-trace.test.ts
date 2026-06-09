import assert from "node:assert/strict";
import test from "node:test";

import {
  DeterministicVse,
  createResearchRdt,
  hashObject,
  sha256Hex,
  verifyMerkleProof,
  verifyResearchRdt,
  type Hex,
  type TaskGraph,
} from "../../packages/shared/src/index.ts";

const asHex = (value: string): Hex => sha256Hex(value);

test("RDT aggregation binds task, executor, refsRoot, and bundleRoot", () => {
  const rve0 = asHex("rve-0");
  const rve1 = asHex("rve-1");
  const token = createResearchRdt(
    {
      taskId: asHex("task"),
      teeId: asHex("tee"),
      refsRoot: asHex("refs"),
      hBundle: asHex("bundle"),
      n: 6,
      k: 4,
    },
    [
      { id: rve0, key: "key-0", registryIndex: 0 },
      { id: rve1, key: "key-1", registryIndex: 1 },
    ],
    3,
  );
  assert.equal(
    verifyResearchRdt(token, new Map([[rve0, "key-0"], [rve1, "key-1"]]), 2),
    true,
  );
  assert.equal(verifyResearchRdt({ ...token, refsRoot: asHex("tampered") }, new Map([[rve0, "key-0"], [rve1, "key-1"]]), 2), false);
});

test("VSE execution and trace commitments are deterministic", () => {
  const graph: TaskGraph = {
    version: 1,
    nodes: [
      { id: "digest", op: "Hash", inputs: ["input"], critical: true },
      { id: "copy", op: "Identity", inputs: ["digest"] },
    ],
    outputs: ["copy"],
  };
  const taskId = asHex("task");
  const teeId = asHex("tee");
  const rveId = asHex("rve");
  const rdt = createResearchRdt(
    {
      taskId,
      teeId,
      refsRoot: asHex("refs"),
      hBundle: asHex("bundle"),
      n: 6,
      k: 4,
    },
    [{ id: rveId, key: "rve-key", registryIndex: 0 }],
    1,
  );
  const context = {
    taskId,
    teeId,
    vseId: asHex("vse"),
    leaseId: asHex("lease"),
    graphRoot: hashObject(graph),
    refsRoot: rdt.refsRoot,
    inputCommit: asHex("input-commit"),
    resourceToken: rdt,
    epoch: 7n,
    signingKey: "tee-key",
  };
  const vse = new DeterministicVse();
  const first = vse.execute(graph, new Map([["input", new Uint8Array([1, 2, 3])]]), context);
  const second = vse.execute(graph, new Map([["input", new Uint8Array([1, 2, 3])]]), context);
  assert.deepEqual(first.commitment, second.commitment);
  const opening = vse.opening(first, 0);
  assert.equal(verifyMerkleProof(opening.eventHash, opening.merkleProof, first.commitment.tl1Root), true);
});
