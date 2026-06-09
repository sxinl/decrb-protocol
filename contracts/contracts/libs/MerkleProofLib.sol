// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title SHA-256 Merkle proof verifier
/// @notice Mirrors packages/shared/src/merkle.ts so software and chain proofs match.
library MerkleProofLib {
    function verify(
        bytes32 leaf,
        bytes32[] calldata proof,
        bool[] calldata siblingOnLeft,
        bytes32 expectedRoot
    ) internal pure returns (bool) {
        if (proof.length != siblingOnLeft.length) return false;
        bytes32 accumulator = leaf;
        for (uint256 index = 0; index < proof.length; index++) {
            accumulator = siblingOnLeft[index]
                ? sha256(abi.encodePacked(proof[index], accumulator))
                : sha256(abi.encodePacked(accumulator, proof[index]));
        }
        return accumulator == expectedRoot;
    }
}
