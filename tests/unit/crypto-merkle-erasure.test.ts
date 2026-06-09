import assert from "node:assert/strict";
import test from "node:test";

import {
  buildMerkleTree,
  decodeReedSolomon,
  encodeReedSolomon,
  getMerkleProof,
  sha256Hex,
  verifyMerkleProof,
} from "../../packages/shared/src/index.ts";

test("Merkle proofs preserve ordered SHA-256 semantics", () => {
  const leaves = ["a", "b", "c", "d", "e"].map(sha256Hex);
  const tree = buildMerkleTree(leaves);
  leaves.forEach((leaf, index) => {
    assert.equal(verifyMerkleProof(leaf, getMerkleProof(tree, index), tree.root), true);
  });
  assert.equal(verifyMerkleProof(sha256Hex("tampered"), getMerkleProof(tree, 2), tree.root), false);
});

test("GF(256) Reed-Solomon recovers data from mixed data/parity shards", () => {
  const input = new TextEncoder().encode(
    "DEC-RB reproducibility test: any k shards should reconstruct the original resource.",
  );
  const encoded = encodeReedSolomon(input, 7, 4);
  const available = [0, 2, 4, 6].map((index) => ({ index, shard: encoded.shards[index]! }));
  const decoded = decodeReedSolomon(available, encoded.n, encoded.k, encoded.originalLength);
  assert.deepEqual(decoded, input);
});
