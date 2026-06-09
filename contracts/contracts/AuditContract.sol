// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ICryptoVerifier.sol";
import "./interfaces/IRegistry.sol";
import "./interfaces/ITaskContract.sol";
import "./libs/MerkleProofLib.sol";
import "./libs/Ownable.sol";
import "./libs/ReentrancyGuard.sol";

/// @title PoSE Audit Aggregator
/// @notice Verifies trace openings, local proof envelopes, and quorum votes.
contract AuditContract is Ownable, ReentrancyGuard {
    struct Vote {
        bytes32 auditorId;
        bool accept;
        bytes32 evidenceHash;
        address account;
    }

    IRegistry public immutable registry;
    ICryptoVerifier public immutable verifier;
    ITaskContract public taskContract;

    mapping(bytes32 => mapping(uint32 => bool)) public openingAccepted;
    mapping(bytes32 => mapping(uint32 => bool)) public groupOpeningAccepted;
    mapping(bytes32 => mapping(uint32 => bool)) public localProofAccepted;
    mapping(bytes32 => mapping(address => bool)) public hasVoted;
    mapping(bytes32 => Vote[]) private _votes;
    mapping(bytes32 => bool) public auditCompleted;
    mapping(bytes32 => address[]) private _acceptedAuditors;

    event TaskContractConfigured(address indexed taskContract);
    event OpeningVerified(bytes32 indexed taskId, uint32 indexed eventIndex, bytes32 eventHash);
    event GroupOpeningVerified(bytes32 indexed taskId, uint32 indexed groupIndex, bytes32 groupRoot);
    event LocalProofVerified(bytes32 indexed taskId, uint32 indexed eventIndex, bytes32 statementHash);
    event AuditVoteSubmitted(
        bytes32 indexed taskId,
        bytes32 indexed auditorId,
        bool accept,
        bytes32 evidenceHash
    );
    event AuditCompleted(bytes32 indexed taskId, bool accepted, uint8 securityLevel);

    error TaskContractNotConfigured();
    error UnauthorizedAuditor(address account);
    error DuplicateVote(bytes32 taskId, address account);
    error InvalidOpening(bytes32 taskId, uint32 eventIndex);
    error InvalidLocalProof(bytes32 taskId, uint32 eventIndex);
    error InsufficientVotes(uint256 required, uint256 provided);
    error AlreadyAggregated(bytes32 taskId);

    constructor(address registryAddress, address verifierAddress) {
        registry = IRegistry(registryAddress);
        verifier = ICryptoVerifier(verifierAddress);
    }

    function setTaskContract(address taskAddress) external onlyOwner {
        taskContract = ITaskContract(taskAddress);
        emit TaskContractConfigured(taskAddress);
    }

    function submitOpening(
        bytes32 taskId,
        uint32 eventIndex,
        bytes32 eventHash,
        bytes32[] calldata proof,
        bool[] calldata siblingOnLeft,
        bytes calldata evidence
    ) external {
        _requireTask();
        (bytes32 tl1Root, , uint32 traceLength, ) = taskContract.getTraceRoots(taskId);
        if (
            eventIndex >= traceLength
                || evidence.length == 0
                || !MerkleProofLib.verify(eventHash, proof, siblingOnLeft, tl1Root)
        ) {
            revert InvalidOpening(taskId, eventIndex);
        }
        openingAccepted[taskId][eventIndex] = true;
        emit OpeningVerified(taskId, eventIndex, eventHash);
    }

    function submitLocalProof(
        bytes32 taskId,
        uint32 eventIndex,
        bytes32 statementHash,
        bytes calldata proof
    ) external {
        _requireTask();
        (, , uint32 traceLength, ) = taskContract.getTraceRoots(taskId);
        if (eventIndex >= traceLength || !verifier.verifyLocalProof(statementHash, proof)) {
            revert InvalidLocalProof(taskId, eventIndex);
        }
        localProofAccepted[taskId][eventIndex] = true;
        emit LocalProofVerified(taskId, eventIndex, statementHash);
    }

    function submitGroupOpening(
        bytes32 taskId,
        uint32 groupIndex,
        bytes32 groupRoot,
        bytes32[] calldata proof,
        bool[] calldata siblingOnLeft
    ) external {
        _requireTask();
        (, bytes32 tl2Root, , uint32 groupCount) = taskContract.getTraceRoots(taskId);
        if (
            groupIndex >= groupCount
                || !MerkleProofLib.verify(groupRoot, proof, siblingOnLeft, tl2Root)
        ) {
            revert InvalidOpening(taskId, groupIndex);
        }
        groupOpeningAccepted[taskId][groupIndex] = true;
        emit GroupOpeningVerified(taskId, groupIndex, groupRoot);
    }

    function submitAuditVote(bytes32 taskId, bool accept, bytes32 evidenceHash) external nonReentrant {
        bytes32 auditorId = registry.auditorIdOfAccount(msg.sender);
        if (auditorId == bytes32(0) || !registry.isActiveAuditor(auditorId)) {
            revert UnauthorizedAuditor(msg.sender);
        }
        if (hasVoted[taskId][msg.sender]) revert DuplicateVote(taskId, msg.sender);
        if (accept) _requireEvidence(taskId);
        hasVoted[taskId][msg.sender] = true;
        _votes[taskId].push(
            Vote({auditorId: auditorId, accept: accept, evidenceHash: evidenceHash, account: msg.sender})
        );
        emit AuditVoteSubmitted(taskId, auditorId, accept, evidenceHash);
    }

    function aggregateVotes(bytes32 taskId, bytes calldata poseCertificate) external {
        _requireTask();
        if (auditCompleted[taskId]) revert AlreadyAggregated(taskId);
        (, , , uint16 policyMinimum) = taskContract.auditPolicyOf(taskId);
        uint16 proofMinimum = taskContract.minAuditorsOf(taskId);
        uint16 minimum = policyMinimum > proofMinimum ? policyMinimum : proofMinimum;
        Vote[] storage votes = _votes[taskId];
        if (votes.length < minimum) revert InsufficientVotes(minimum, votes.length);
        if (poseCertificate.length < 32) revert InvalidLocalProof(taskId, 0);

        uint256 acceptCount;
        uint256 rejectCount;
        for (uint256 index = 0; index < votes.length; index++) {
            if (votes[index].accept) {
                acceptCount++;
                _acceptedAuditors[taskId].push(votes[index].account);
            } else {
                rejectCount++;
            }
        }
        bool accepted = acceptCount >= minimum && acceptCount > rejectCount;
        auditCompleted[taskId] = true;
        taskContract.aggregateAudit(taskId, poseCertificate, accepted);
        emit AuditCompleted(taskId, accepted, taskContract.proofLevelOf(taskId));
    }

    function votesOf(bytes32 taskId) external view returns (Vote[] memory) {
        return _votes[taskId];
    }

    function acceptedAuditors(bytes32 taskId) external view returns (address[] memory) {
        return _acceptedAuditors[taskId];
    }

    function _requireTask() private view {
        if (address(taskContract) == address(0)) revert TaskContractNotConfigured();
    }

    function _requireEvidence(bytes32 taskId) private view {
        (uint32[] memory cL1, uint32[] memory cL2, uint32[] memory cCritical) =
            taskContract.getChallenges(taskId);
        for (uint256 index = 0; index < cL1.length; index++) {
            if (!openingAccepted[taskId][cL1[index]]) revert InvalidOpening(taskId, cL1[index]);
        }
        for (uint256 index = 0; index < cL2.length; index++) {
            if (!groupOpeningAccepted[taskId][cL2[index]]) revert InvalidOpening(taskId, cL2[index]);
        }
        bool enhanced = taskContract.proofLevelOf(taskId) == 2;
        for (uint256 index = 0; index < cCritical.length; index++) {
            uint32 eventIndex = cCritical[index];
            if (!openingAccepted[taskId][eventIndex]) revert InvalidOpening(taskId, eventIndex);
            if (enhanced && !localProofAccepted[taskId][eventIndex]) {
                revert InvalidLocalProof(taskId, eventIndex);
            }
        }
    }
}
