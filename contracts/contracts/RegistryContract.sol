// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./libs/Ownable.sol";
import "./libs/ReentrancyGuard.sol";
import "./interfaces/ICryptoVerifier.sol";

interface IAttestationRegistry {
    function isValid(bytes32 evidenceId, bytes32 entityId, bytes32 expectedReportData)
        external
        view
        returns (bool);
}

/// @title DEC-RB Entity Registry
/// @notice Stores TEE-E, VSE, RVE, and auditor identities used by the protocol.
contract RegistryContract is Ownable, ReentrancyGuard {
    enum EntityStatus {
        Inactive,
        Active,
        Slashed
    }

    enum EntityKind {
        TEE,
        VSE,
        RVE,
        Auditor
    }

    struct TEERecord {
        bytes32 mrenclave;
        bytes32 pkAtt;
        bytes blsPublicKey;
        bytes proofOfPossession;
        bytes32 attestationEvidenceId;
        bytes32 attestationReportData;
        bytes32 vseId;
        bytes32 operatorId;
        uint256 stake;
        EntityStatus status;
        address account;
        bool cryptographicallyVerified;
    }

    struct VSERecord {
        bytes32 mrenclaveVSE;
        bytes32[] opSet;
        bytes32 semanticsHash;
        bytes32 quantSpec;
        address verifierContract;
        EntityStatus status;
    }

    struct RVERecord {
        bytes pkBls;
        bytes proofOfPossession;
        bytes32 operatorId;
        uint256 stake;
        bytes32 capability;
        bytes32 attestationEvidenceId;
        bytes32 attestationReportData;
        EntityStatus status;
        address account;
        bool cryptographicallyVerified;
    }

    struct AuditorRecord {
        bytes32 operatorId;
        bytes publicKey;
        uint256 stake;
        EntityStatus status;
        address account;
        bool cryptographicallyVerified;
    }

    struct ResourceRecord {
        string sid;
        string version;
        bytes32 refsRoot;
        bytes32 bundleRoot;
        string uri;
        address provider;
        bool active;
    }

    uint256 public constant MIN_ENTITY_STAKE = 0.01 ether;
    ICryptoVerifier public cryptoVerifier;
    IAttestationRegistry public attestationRegistry;
    bool public secureMode;

    mapping(bytes32 => TEERecord) private _tees;
    mapping(bytes32 => VSERecord) private _vses;
    mapping(bytes32 => RVERecord) private _rves;
    mapping(bytes32 => AuditorRecord) private _auditors;
    mapping(bytes32 => ResourceRecord) private _resources;
    mapping(address => bytes32) private _auditorByAccount;

    mapping(bytes32 => bool) private _teeExists;
    mapping(bytes32 => bool) private _vseExists;
    mapping(bytes32 => bool) private _rveExists;
    mapping(bytes32 => bool) private _auditorExists;

    bytes32[] private _teeIds;
    bytes32[] private _rveIds;
    bytes32[] private _auditorIds;

    event EntityRegistered(EntityKind indexed entityKind, bytes32 indexed entityId, address indexed account);
    event StatusChanged(EntityKind indexed entityKind, bytes32 indexed entityId, EntityStatus status);
    event EntitySlashed(
        EntityKind indexed entityKind,
        bytes32 indexed entityId,
        uint256 amount,
        bytes32 indexed reason
    );
    event ResourceRegistered(
        bytes32 indexed resourceId,
        address indexed provider,
        bytes32 indexed refsRoot,
        bytes32 bundleRoot,
        string sid,
        string version,
        string uri
    );
    event SecurityConfigured(address indexed cryptoVerifier, address indexed attestationRegistry, bool secureMode);

    error AlreadyRegistered(EntityKind entityKind, bytes32 entityId);
    error UnknownEntity(EntityKind entityKind, bytes32 entityId);
    error InsufficientStake(uint256 required, uint256 provided);
    error InvalidIdentifier();
    error InvalidAmount(uint256 amount);
    error SecureRegistrationRequired();
    error InvalidProofOfPossession();
    error InvalidAttestation();

    function configureSecurity(
        address verifierAddress,
        address attestationRegistryAddress,
        bool requireSecureRegistration
    ) external onlyOwner {
        if (verifierAddress == address(0)) revert InvalidIdentifier();
        if (requireSecureRegistration && attestationRegistryAddress == address(0)) revert InvalidIdentifier();
        cryptoVerifier = ICryptoVerifier(verifierAddress);
        attestationRegistry = IAttestationRegistry(attestationRegistryAddress);
        secureMode = requireSecureRegistration;
        emit SecurityConfigured(verifierAddress, attestationRegistryAddress, requireSecureRegistration);
    }

    function registerTEE(
        bytes32 teeId,
        bytes32 mrenclave,
        bytes32 pkAtt,
        bytes32 vseId,
        bytes32 operatorId
    ) external payable nonReentrant {
        if (secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(teeId);
        if (_teeExists[teeId]) revert AlreadyRegistered(EntityKind.TEE, teeId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        _tees[teeId] = TEERecord({
            mrenclave: mrenclave,
            pkAtt: pkAtt,
            blsPublicKey: abi.encodePacked(pkAtt),
            proofOfPossession: bytes("research"),
            attestationEvidenceId: bytes32(0),
            attestationReportData: bytes32(0),
            vseId: vseId,
            operatorId: operatorId,
            stake: msg.value,
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: false
        });
        _teeExists[teeId] = true;
        _teeIds.push(teeId);
        emit EntityRegistered(EntityKind.TEE, teeId, msg.sender);
    }

    function registerTEESecure(
        bytes32 teeId,
        bytes32 mrenclave,
        bytes32 vseId,
        bytes32 operatorId,
        bytes calldata blsPublicKey,
        bytes calldata proofOfPossession,
        bytes calldata negativePopMessagePoint,
        bytes32 attestationReportData,
        bytes32 attestationEvidenceId
    ) external payable nonReentrant {
        if (!secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(teeId);
        if (_teeExists[teeId]) revert AlreadyRegistered(EntityKind.TEE, teeId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        if (!cryptoVerifier.verifyProofOfPossession(blsPublicKey, proofOfPossession, negativePopMessagePoint)) {
            revert InvalidProofOfPossession();
        }
        if (!attestationRegistry.isValid(attestationEvidenceId, teeId, attestationReportData)) {
            revert InvalidAttestation();
        }
        _tees[teeId] = TEERecord({
            mrenclave: mrenclave,
            pkAtt: attestationReportData,
            blsPublicKey: blsPublicKey,
            proofOfPossession: proofOfPossession,
            attestationEvidenceId: attestationEvidenceId,
            attestationReportData: attestationReportData,
            vseId: vseId,
            operatorId: operatorId,
            stake: msg.value,
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: true
        });
        _teeExists[teeId] = true;
        _teeIds.push(teeId);
        emit EntityRegistered(EntityKind.TEE, teeId, msg.sender);
    }

    function registerVSE(
        bytes32 vseId,
        bytes32 mrenclaveVSE,
        bytes32[] calldata opSet,
        bytes32 semanticsHash,
        bytes32 quantSpec,
        address verifierContract
    ) external onlyOwner {
        _requireIdentifier(vseId);
        if (_vseExists[vseId]) revert AlreadyRegistered(EntityKind.VSE, vseId);
        _vses[vseId] = VSERecord({
            mrenclaveVSE: mrenclaveVSE,
            opSet: opSet,
            semanticsHash: semanticsHash,
            quantSpec: quantSpec,
            verifierContract: verifierContract,
            status: EntityStatus.Inactive
        });
        _vseExists[vseId] = true;
        emit EntityRegistered(EntityKind.VSE, vseId, msg.sender);
    }

    function registerRVE(
        bytes32 rveId,
        bytes calldata pkBls,
        bytes calldata proofOfPossession,
        bytes32 operatorId,
        bytes32 capability
    ) external payable nonReentrant {
        if (secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(rveId);
        if (_rveExists[rveId]) revert AlreadyRegistered(EntityKind.RVE, rveId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        _rves[rveId] = RVERecord({
            pkBls: pkBls,
            proofOfPossession: proofOfPossession,
            operatorId: operatorId,
            stake: msg.value,
            capability: capability,
            attestationEvidenceId: bytes32(0),
            attestationReportData: bytes32(0),
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: false
        });
        _rveExists[rveId] = true;
        _rveIds.push(rveId);
        emit EntityRegistered(EntityKind.RVE, rveId, msg.sender);
    }

    function registerRVESecure(
        bytes32 rveId,
        bytes calldata pkBls,
        bytes calldata proofOfPossession,
        bytes calldata negativePopMessagePoint,
        bytes32 operatorId,
        bytes32 capability,
        bytes32 attestationReportData,
        bytes32 attestationEvidenceId
    ) external payable nonReentrant {
        if (!secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(rveId);
        if (_rveExists[rveId]) revert AlreadyRegistered(EntityKind.RVE, rveId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        if (!cryptoVerifier.verifyProofOfPossession(pkBls, proofOfPossession, negativePopMessagePoint)) {
            revert InvalidProofOfPossession();
        }
        if (!attestationRegistry.isValid(attestationEvidenceId, rveId, attestationReportData)) {
            revert InvalidAttestation();
        }
        _rves[rveId] = RVERecord({
            pkBls: pkBls,
            proofOfPossession: proofOfPossession,
            operatorId: operatorId,
            stake: msg.value,
            capability: capability,
            attestationEvidenceId: attestationEvidenceId,
            attestationReportData: attestationReportData,
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: true
        });
        _rveExists[rveId] = true;
        _rveIds.push(rveId);
        emit EntityRegistered(EntityKind.RVE, rveId, msg.sender);
    }

    function registerAuditor(
        bytes32 auditorId,
        bytes32 operatorId,
        bytes calldata publicKey
    ) external payable nonReentrant {
        if (secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(auditorId);
        if (_auditorExists[auditorId]) revert AlreadyRegistered(EntityKind.Auditor, auditorId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        _auditors[auditorId] = AuditorRecord({
            operatorId: operatorId,
            publicKey: publicKey,
            stake: msg.value,
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: false
        });
        _auditorExists[auditorId] = true;
        _auditorIds.push(auditorId);
        _auditorByAccount[msg.sender] = auditorId;
        emit EntityRegistered(EntityKind.Auditor, auditorId, msg.sender);
    }

    function registerAuditorSecure(
        bytes32 auditorId,
        bytes32 operatorId,
        bytes calldata publicKey,
        bytes calldata proofOfPossession,
        bytes calldata negativePopMessagePoint
    ) external payable nonReentrant {
        if (!secureMode) revert SecureRegistrationRequired();
        _requireIdentifier(auditorId);
        if (_auditorExists[auditorId]) revert AlreadyRegistered(EntityKind.Auditor, auditorId);
        if (msg.value < MIN_ENTITY_STAKE) revert InsufficientStake(MIN_ENTITY_STAKE, msg.value);
        if (!cryptoVerifier.verifyProofOfPossession(publicKey, proofOfPossession, negativePopMessagePoint)) {
            revert InvalidProofOfPossession();
        }
        _auditors[auditorId] = AuditorRecord({
            operatorId: operatorId,
            publicKey: publicKey,
            stake: msg.value,
            status: EntityStatus.Inactive,
            account: msg.sender,
            cryptographicallyVerified: true
        });
        _auditorExists[auditorId] = true;
        _auditorIds.push(auditorId);
        _auditorByAccount[msg.sender] = auditorId;
        emit EntityRegistered(EntityKind.Auditor, auditorId, msg.sender);
    }

    function registerResource(
        string calldata sid,
        string calldata version,
        bytes32 refsRoot,
        bytes32 bundleRoot,
        string calldata uri
    ) external returns (bytes32 resourceId) {
        if (bytes(sid).length == 0 || bytes(version).length == 0 || refsRoot == bytes32(0) || bundleRoot == bytes32(0)) {
            revert InvalidIdentifier();
        }
        resourceId = sha256(abi.encodePacked("DEC-RB:RESOURCE:v2", msg.sender, sid, version, refsRoot, bundleRoot));
        _resources[resourceId] = ResourceRecord({
            sid: sid,
            version: version,
            refsRoot: refsRoot,
            bundleRoot: bundleRoot,
            uri: uri,
            provider: msg.sender,
            active: true
        });
        emit ResourceRegistered(resourceId, msg.sender, refsRoot, bundleRoot, sid, version, uri);
    }

    function activate(EntityKind entityKind, bytes32 entityId) external onlyOwner {
        _setStatus(entityKind, entityId, EntityStatus.Active);
    }

    function deactivate(EntityKind entityKind, bytes32 entityId) external onlyOwner {
        _setStatus(entityKind, entityId, EntityStatus.Inactive);
    }

    function slash(
        EntityKind entityKind,
        bytes32 entityId,
        uint256 amount,
        bytes32 reason
    ) external onlyOwner nonReentrant {
        if (amount == 0) revert InvalidAmount(amount);
        uint256 remaining;
        if (entityKind == EntityKind.TEE) {
            if (!_teeExists[entityId]) revert UnknownEntity(entityKind, entityId);
            TEERecord storage record = _tees[entityId];
            uint256 deduction = amount > record.stake ? record.stake : amount;
            record.stake -= deduction;
            remaining = record.stake;
        } else if (entityKind == EntityKind.RVE) {
            if (!_rveExists[entityId]) revert UnknownEntity(entityKind, entityId);
            RVERecord storage record = _rves[entityId];
            uint256 deduction = amount > record.stake ? record.stake : amount;
            record.stake -= deduction;
            remaining = record.stake;
        } else if (entityKind == EntityKind.Auditor) {
            if (!_auditorExists[entityId]) revert UnknownEntity(entityKind, entityId);
            AuditorRecord storage record = _auditors[entityId];
            uint256 deduction = amount > record.stake ? record.stake : amount;
            record.stake -= deduction;
            remaining = record.stake;
        } else {
            revert InvalidAmount(amount);
        }
        if (remaining == 0) _setStatus(entityKind, entityId, EntityStatus.Slashed);
        emit EntitySlashed(entityKind, entityId, amount, reason);
    }

    function isActiveTEE(bytes32 teeId) external view returns (bool) {
        return _teeExists[teeId] && _tees[teeId].status == EntityStatus.Active;
    }

    function isActiveVSE(bytes32 vseId) external view returns (bool) {
        return _vseExists[vseId] && _vses[vseId].status == EntityStatus.Active;
    }

    function isActiveRVE(bytes32 rveId) external view returns (bool) {
        return _rveExists[rveId] && _rves[rveId].status == EntityStatus.Active;
    }

    function isActiveAuditor(bytes32 auditorId) external view returns (bool) {
        return _auditorExists[auditorId] && _auditors[auditorId].status == EntityStatus.Active;
    }

    function teeVseId(bytes32 teeId) external view returns (bytes32) {
        return _tees[teeId].vseId;
    }

    function teeOperator(bytes32 teeId) external view returns (bytes32) {
        return _tees[teeId].operatorId;
    }

    function rveOperator(bytes32 rveId) external view returns (bytes32) {
        return _rves[rveId].operatorId;
    }

    function teeAccount(bytes32 teeId) external view returns (address) {
        return _tees[teeId].account;
    }

    function rveAccount(bytes32 rveId) external view returns (address) {
        return _rves[rveId].account;
    }

    function teePublicKey(bytes32 teeId) external view returns (bytes memory) {
        return _tees[teeId].blsPublicKey;
    }

    function rvePublicKey(bytes32 rveId) external view returns (bytes memory) {
        return _rves[rveId].pkBls;
    }

    function auditorIdOfAccount(address account) external view returns (bytes32) {
        return _auditorByAccount[account];
    }

    function listTEEIds() external view returns (bytes32[] memory) {
        return _teeIds;
    }

    function listRVEIds() external view returns (bytes32[] memory) {
        return _rveIds;
    }

    function listAuditorIds() external view returns (bytes32[] memory) {
        return _auditorIds;
    }

    function getTEE(bytes32 teeId) external view returns (TEERecord memory) {
        return _tees[teeId];
    }

    function getVSE(bytes32 vseId) external view returns (VSERecord memory) {
        return _vses[vseId];
    }

    function getRVE(bytes32 rveId) external view returns (RVERecord memory) {
        return _rves[rveId];
    }

    function getAuditor(bytes32 auditorId) external view returns (AuditorRecord memory) {
        return _auditors[auditorId];
    }

    function getResource(bytes32 resourceId) external view returns (ResourceRecord memory) {
        return _resources[resourceId];
    }

    function _setStatus(EntityKind entityKind, bytes32 entityId, EntityStatus status) private {
        if (entityKind == EntityKind.TEE) {
            if (!_teeExists[entityId]) revert UnknownEntity(entityKind, entityId);
            if (secureMode && status == EntityStatus.Active && !_tees[entityId].cryptographicallyVerified) {
                revert SecureRegistrationRequired();
            }
            _tees[entityId].status = status;
        } else if (entityKind == EntityKind.VSE) {
            if (!_vseExists[entityId]) revert UnknownEntity(entityKind, entityId);
            _vses[entityId].status = status;
        } else if (entityKind == EntityKind.RVE) {
            if (!_rveExists[entityId]) revert UnknownEntity(entityKind, entityId);
            if (secureMode && status == EntityStatus.Active && !_rves[entityId].cryptographicallyVerified) {
                revert SecureRegistrationRequired();
            }
            _rves[entityId].status = status;
        } else {
            if (!_auditorExists[entityId]) revert UnknownEntity(entityKind, entityId);
            if (secureMode && status == EntityStatus.Active && !_auditors[entityId].cryptographicallyVerified) {
                revert SecureRegistrationRequired();
            }
            _auditors[entityId].status = status;
        }
        emit StatusChanged(entityKind, entityId, status);
    }

    function _requireIdentifier(bytes32 entityId) private pure {
        if (entityId == bytes32(0)) revert InvalidIdentifier();
    }
}
