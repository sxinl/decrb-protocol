// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./libs/Ownable.sol";

/// @title Quorum registry for Intel DCAP quote-verification results
/// @notice Verifiers run Intel QVL/Gramine RA-TLS off-chain and sign the
///         canonical evidence digest. This contract never claims to parse a quote in EVM.
contract AttestationRegistry is Ownable {
    enum QvResult {
        Unspecified,
        Ok,
        ConfigNeeded,
        OutOfDate,
        Invalid
    }

    struct Evidence {
        bytes32 entityId;
        bytes32 quoteHash;
        bytes32 reportData;
        bytes32 mrenclave;
        bytes32 mrsigner;
        uint16 isvProdId;
        uint16 isvSvn;
        QvResult qvResult;
        uint64 verifiedAt;
        uint64 validUntil;
        bool revoked;
    }

    bytes32 public constant DOMAIN = keccak256("DEC-RB:DCAP-EVIDENCE:v2");
    uint16 public threshold;
    mapping(address => bool) public isVerifier;
    mapping(bytes32 => Evidence) private _evidence;

    event VerifierConfigured(address indexed verifier, bool enabled);
    event ThresholdConfigured(uint16 threshold);
    event EvidenceAccepted(bytes32 indexed evidenceId, bytes32 indexed entityId, bytes32 indexed quoteHash);
    event EvidenceRevoked(bytes32 indexed evidenceId);

    error InvalidThreshold();
    error InvalidEvidence();
    error InsufficientVerifierSignatures(uint256 required, uint256 provided);
    error DuplicateVerifier(address verifier);

    constructor(address[] memory verifiers, uint16 initialThreshold) {
        _configure(verifiers, initialThreshold);
    }

    function configure(address[] calldata verifiers, uint16 newThreshold) external onlyOwner {
        _configure(verifiers, newThreshold);
    }

    function submit(Evidence calldata evidence, bytes[] calldata signatures) external returns (bytes32 evidenceId) {
        if (
            evidence.entityId == bytes32(0)
                || evidence.quoteHash == bytes32(0)
                || evidence.reportData == bytes32(0)
                || evidence.mrenclave == bytes32(0)
                || evidence.qvResult != QvResult.Ok
                || evidence.validUntil <= block.timestamp
                || evidence.verifiedAt > block.timestamp + 5 minutes
        ) revert InvalidEvidence();

        evidenceId = evidenceDigest(evidence);
        if (_evidence[evidenceId].entityId != bytes32(0)) revert InvalidEvidence();
        uint256 accepted;
        address[] memory seen = new address[](signatures.length);
        bytes32 signedDigest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", evidenceId));
        for (uint256 index = 0; index < signatures.length; index++) {
            address signer = _recover(signedDigest, signatures[index]);
            if (!isVerifier[signer]) continue;
            for (uint256 cursor = 0; cursor < accepted; cursor++) {
                if (seen[cursor] == signer) revert DuplicateVerifier(signer);
            }
            seen[accepted] = signer;
            accepted++;
        }
        if (accepted < threshold) revert InsufficientVerifierSignatures(threshold, accepted);
        _evidence[evidenceId] = evidence;
        emit EvidenceAccepted(evidenceId, evidence.entityId, evidence.quoteHash);
    }

    function revoke(bytes32 evidenceId) external onlyOwner {
        _evidence[evidenceId].revoked = true;
        emit EvidenceRevoked(evidenceId);
    }

    function evidenceDigest(Evidence calldata evidence) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN,
                evidence.entityId,
                evidence.quoteHash,
                evidence.reportData,
                evidence.mrenclave,
                evidence.mrsigner,
                evidence.isvProdId,
                evidence.isvSvn,
                evidence.qvResult,
                evidence.verifiedAt,
                evidence.validUntil
            )
        );
    }

    function isValid(
        bytes32 evidenceId,
        bytes32 entityId,
        bytes32 expectedReportData
    ) external view returns (bool) {
        Evidence storage evidence = _evidence[evidenceId];
        return evidence.entityId == entityId
            && evidence.reportData == expectedReportData
            && evidence.qvResult == QvResult.Ok
            && !evidence.revoked
            && evidence.validUntil >= block.timestamp;
    }

    function getEvidence(bytes32 evidenceId) external view returns (Evidence memory) {
        return _evidence[evidenceId];
    }

    function _configure(address[] memory verifiers, uint16 newThreshold) private {
        if (newThreshold == 0 || newThreshold > verifiers.length) revert InvalidThreshold();
        for (uint256 index = 0; index < verifiers.length; index++) {
            if (verifiers[index] == address(0)) revert InvalidEvidence();
            isVerifier[verifiers[index]] = true;
            emit VerifierConfigured(verifiers[index], true);
        }
        threshold = newThreshold;
        emit ThresholdConfigured(newThreshold);
    }

    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address signer) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        signer = ecrecover(digest, v, r, s);
    }
}
