// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Pluggable cryptographic verifier
/// @notice Production deployments use EIP-2537 BLS12-381 precompiles.
interface ICryptoVerifier {
    function verifyRDT(
        bytes32 digest,
        bytes calldata aggregatedSignature,
        bytes calldata negativeMessagePoint,
        bytes[] calldata publicKeys,
        uint16 minimumSigners
    ) external view returns (bool);

    function verifyPoTC(
        bytes32 digest,
        bytes calldata potc,
        bytes calldata negativeMessagePoint,
        bytes calldata publicKey
    ) external view returns (bool);

    function verifyProofOfPossession(
        bytes calldata publicKey,
        bytes calldata proof,
        bytes calldata negativeMessagePoint
    ) external view returns (bool);

    function verifyLocalProof(bytes32 statementHash, bytes calldata proof) external view returns (bool);
}
