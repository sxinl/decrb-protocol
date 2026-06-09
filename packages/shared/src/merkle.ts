import { concatBytes, hexToBytes, sha256Hex } from "./crypto.ts";
import type { Hex, MerkleProofStep } from "./types.ts";

export interface MerkleTree {
  readonly leaves: Hex[];
  readonly levels: Hex[][];
  readonly root: Hex;
}

function hashPair(left: Hex, right: Hex): Hex {
  return sha256Hex(concatBytes(hexToBytes(left), hexToBytes(right)));
}

export function buildMerkleTree(inputLeaves: Hex[]): MerkleTree {
  if (inputLeaves.length === 0) {
    throw new Error("A Merkle tree requires at least one leaf");
  }
  const leaves = [...inputLeaves];
  const levels: Hex[][] = [leaves];
  let current = leaves;
  while (current.length > 1) {
    const next: Hex[] = [];
    for (let index = 0; index < current.length; index += 2) {
      const left = current[index];
      const right = current[index + 1] ?? left;
      if (left === undefined || right === undefined) {
        throw new Error("Malformed Merkle level");
      }
      next.push(hashPair(left, right));
    }
    levels.push(next);
    current = next;
  }
  const root = current[0];
  if (root === undefined) throw new Error("Merkle root was not produced");
  return { leaves, levels, root };
}

export function getMerkleProof(tree: MerkleTree, leafIndex: number): MerkleProofStep[] {
  if (!Number.isInteger(leafIndex) || leafIndex < 0 || leafIndex >= tree.leaves.length) {
    throw new RangeError(`Invalid Merkle leaf index: ${leafIndex}`);
  }
  const proof: MerkleProofStep[] = [];
  let index = leafIndex;
  for (let levelIndex = 0; levelIndex < tree.levels.length - 1; levelIndex += 1) {
    const level = tree.levels[levelIndex];
    if (level === undefined) throw new Error("Missing Merkle level");
    const siblingIndex = index ^ 1;
    proof.push({
      sibling: level[siblingIndex] ?? level[index]!,
      siblingOnLeft: siblingIndex < index,
    });
    index = Math.floor(index / 2);
  }
  return proof;
}

export function verifyMerkleProof(leaf: Hex, proof: MerkleProofStep[], root: Hex): boolean {
  let accumulator = leaf;
  for (const step of proof) {
    accumulator = step.siblingOnLeft
      ? hashPair(step.sibling, accumulator)
      : hashPair(accumulator, step.sibling);
  }
  return accumulator.toLowerCase() === root.toLowerCase();
}
