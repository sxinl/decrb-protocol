// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IRegistry {
    function isActiveTEE(bytes32 teeId) external view returns (bool);
    function isActiveVSE(bytes32 vseId) external view returns (bool);
    function isActiveRVE(bytes32 rveId) external view returns (bool);
    function isActiveAuditor(bytes32 auditorId) external view returns (bool);
    function teeVseId(bytes32 teeId) external view returns (bytes32);
    function teeOperator(bytes32 teeId) external view returns (bytes32);
    function rveOperator(bytes32 rveId) external view returns (bytes32);
    function teeAccount(bytes32 teeId) external view returns (address);
    function rveAccount(bytes32 rveId) external view returns (address);
    function teePublicKey(bytes32 teeId) external view returns (bytes memory);
    function rvePublicKey(bytes32 rveId) external view returns (bytes memory);
    function auditorIdOfAccount(address account) external view returns (bytes32);
    function listTEEIds() external view returns (bytes32[] memory);
    function listRVEIds() external view returns (bytes32[] memory);
}
