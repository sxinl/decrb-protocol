// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ICryptoVerifier.sol";

interface ILocalProofVerifier {
    function verify(bytes32 statementHash, bytes calldata proof) external view returns (bool);
}

/// @title BLS12-381 verifier backed by the EIP-2537 precompiles
/// @notice Uses signatures in G1 and public keys in G2. The message point is
///         map_fp_to_g1(SHA-256(protocol digest)), matching shared/src/bls_mcl.cpp.
contract BLS12381CryptoVerifier is ICryptoVerifier {
    address private constant G1_ADD = address(0x0b);
    address private constant G2_ADD = address(0x0d);
    address private constant PAIRING = address(0x0f);
    address private constant MAP_FP_TO_G1 = address(0x10);

    address public immutable localProofVerifier;

    constructor(address localProofVerifierAddress) {
        localProofVerifier = localProofVerifierAddress;
    }

    function verifyRDT(
        bytes32 digest,
        bytes calldata aggregatedSignature,
        bytes calldata negativeMessagePoint,
        bytes[] calldata publicKeys,
        uint16 minimumSigners
    ) external view returns (bool) {
        if (publicKeys.length < minimumSigners || minimumSigners == 0) return false;
        bytes memory aggregateKey = _aggregatePublicKeys(publicKeys);
        if (aggregateKey.length == 0) return false;
        return _verify(digest, aggregatedSignature, negativeMessagePoint, aggregateKey);
    }

    function verifyPoTC(
        bytes32 digest,
        bytes calldata potc,
        bytes calldata negativeMessagePoint,
        bytes calldata publicKey
    ) external view returns (bool) {
        return _verify(digest, potc, negativeMessagePoint, publicKey);
    }

    function verifyProofOfPossession(
        bytes calldata publicKey,
        bytes calldata proof,
        bytes calldata negativeMessagePoint
    ) external view returns (bool) {
        if (publicKey.length != 256) return false;
        bytes32 digest = sha256(abi.encodePacked("DEC-RB:BLS-POP:v2", publicKey));
        return _verify(digest, proof, negativeMessagePoint, publicKey);
    }

    function verifyLocalProof(bytes32 statementHash, bytes calldata proof) external view returns (bool) {
        if (localProofVerifier == address(0)) return false;
        try ILocalProofVerifier(localProofVerifier).verify(statementHash, proof) returns (bool valid) {
            return valid;
        } catch {
            return false;
        }
    }

    function _verify(
        bytes32 digest,
        bytes calldata signature,
        bytes calldata negativeMessagePoint,
        bytes memory publicKey
    ) private view returns (bool) {
        if (digest == bytes32(0) || signature.length != 128 || negativeMessagePoint.length != 128) {
            return false;
        }
        if (publicKey.length != 256) return false;

        bytes memory fieldElement = abi.encodePacked(bytes32(0), digest);
        (bool mapOk, bytes memory messagePoint) = _precompile(MAP_FP_TO_G1, fieldElement, 128);
        if (!mapOk) return false;

        (bool addOk, bytes memory infinity) = _precompile(
            G1_ADD,
            abi.encodePacked(messagePoint, negativeMessagePoint),
            128
        );
        if (!addOk || !_allZero(infinity)) return false;

        bytes memory pairingInput = abi.encodePacked(
            signature,
            _g2Generator(),
            negativeMessagePoint,
            publicKey
        );
        (bool pairingOk, bytes memory result) = _precompile(PAIRING, pairingInput, 32);
        return pairingOk && result.length == 32 && uint8(result[31]) == 1;
    }

    function _aggregatePublicKeys(bytes[] calldata publicKeys) private view returns (bytes memory aggregate) {
        if (publicKeys.length == 0 || publicKeys[0].length != 256) return bytes("");
        aggregate = publicKeys[0];
        for (uint256 index = 1; index < publicKeys.length; index++) {
            if (publicKeys[index].length != 256) return bytes("");
            (bool ok, bytes memory next) = _precompile(
                G2_ADD,
                abi.encodePacked(aggregate, publicKeys[index]),
                256
            );
            if (!ok) return bytes("");
            aggregate = next;
        }
    }

    function _precompile(
        address target,
        bytes memory input,
        uint256 outputLength
    ) private view returns (bool success, bytes memory output) {
        output = new bytes(outputLength);
        assembly ("memory-safe") {
            success := staticcall(gas(), target, add(input, 0x20), mload(input), add(output, 0x20), outputLength)
        }
    }

    function _allZero(bytes memory value) private pure returns (bool) {
        for (uint256 index = 0; index < value.length; index++) {
            if (value[index] != 0) return false;
        }
        return true;
    }

    function _g2Generator() private pure returns (bytes memory) {
        return hex"00000000000000000000000000000000024aa2b2f08f0a91260805272dc51051c6e47ad4fa403b02b4510b647ae3d1770bac0326a805bbefd48056c8c121bdb80000000000000000000000000000000013e02b6052719f607dacd3a088274f65596bd0d09920b61ab5da61bbdc7f5049334cf11213945d57e5ac7d055d042b7e000000000000000000000000000000000ce5d527727d6e118cc9cdc6da2e351aadfd9baa8cbdd3a76d429a695160d12c923ac9cc3baca289e193548608b82801000000000000000000000000000000000606c4a02ea734cc32acd2b02bc28b99cb3e287e85a763af267492ab572e99ab3f370d275cec1da1aaa9075ff05f79be";
    }
}
