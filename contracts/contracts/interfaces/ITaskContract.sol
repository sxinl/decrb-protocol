// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ITaskContract {
    function getTraceRoots(bytes32 taskId)
        external
        view
        returns (bytes32 tl1Root, bytes32 tl2Root, uint32 traceLength, uint32 groupCount);

    function auditPolicyOf(bytes32 taskId)
        external
        view
        returns (uint16 qL1, uint16 qL2, uint16 qCritical, uint16 minAuditVotes);

    function getChallenges(bytes32 taskId)
        external
        view
        returns (uint32[] memory cL1, uint32[] memory cL2, uint32[] memory cCritical);

    function proofLevelOf(bytes32 taskId) external view returns (uint8);
    function minAuditorsOf(bytes32 taskId) external view returns (uint16);
    function aggregateAudit(bytes32 taskId, bytes calldata poseCertificate, bool accepted) external;
}
