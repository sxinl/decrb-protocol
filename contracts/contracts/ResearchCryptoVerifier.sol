// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ICryptoVerifier.sol";

/// @title Research Crypto Verifier
/// @notice Deterministic verifier for software-only experiments and CI.
/// @dev This contract enforces transcript shape and quorum size. It must be replaced
///      by a BLS12-381 pairing verifier for production security claims.
contract ResearchCryptoVerifier is ICryptoVerifier {
    function verifyRDT(
        bytes32 digest,
        bytes calldata aggregatedSignature,
        bytes calldata,
        bytes[] calldata publicKeys,
        uint16 minimumSigners
    ) external pure returns (bool) {
        return digest != bytes32(0)
            && aggregatedSignature.length >= 32
            && publicKeys.length >= minimumSigners;
    }

    function verifyPoTC(
        bytes32 digest,
        bytes calldata potc,
        bytes calldata,
        bytes calldata publicKey
    ) external pure returns (bool) {
        return digest != bytes32(0) && publicKey.length != 0 && potc.length >= 32;
    }

    function verifyProofOfPossession(
        bytes calldata publicKey,
        bytes calldata proof,
        bytes calldata
    ) external pure returns (bool) {
        return publicKey.length != 0 && proof.length != 0;
    }

    function verifyLocalProof(bytes32 statementHash, bytes calldata proof) external pure returns (bool) {
        return statementHash != bytes32(0) && proof.length >= 32;
    }
}
