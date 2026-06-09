// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ICryptoVerifier.sol";
import "./interfaces/IRegistry.sol";
import "./libs/Ownable.sol";
import "./libs/ReentrancyGuard.sol";
import "./PaymentContract.sol";

interface IAuditPayeeSource {
    function acceptedAuditors(bytes32 taskId) external view returns (address[] memory);
}

/// @title DEC-RB and PoSE Task State Machine
/// @notice Manages the complete task lifecycle from manifest commitment to final payment.
contract TaskContract is Ownable, ReentrancyGuard {
    enum TaskStatus {
        None,
        Submitted,
        Assigned,
        ResourceCertified,
        TraceCommitted,
        Challenged,
        AuditAggregated,
        Accepted,
        Rejected,
        Completed,
        Disputed
    }

    enum ProofLevel {
        DECRB,
        PoSELite,
        PoSEEnhanced
    }

    struct AuditPolicy {
        uint16 qL1;
        uint16 qL2;
        uint16 qCritical;
        uint16 minAuditVotes;
    }

    struct ProofPolicy {
        ProofLevel level;
        uint16 minRveSigners;
        uint16 minAuditors;
        bytes32 policyHash;
    }

    struct ResourceDeliveryToken {
        bytes32 taskId;
        bytes32 teeId;
        bytes32 refsRoot;
        bytes32 hBundle;
        string codec;
        uint16 n;
        uint16 k;
        bytes aggregatedSig;
        bytes signerBitmap;
        bytes negativeMessagePoint;
    }

    struct TaskRecord {
        bytes32 taskId;
        uint256 epoch;
        address requester;
        bytes32 vseId;
        bytes32 graphRoot;
        bytes32 refsRoot;
        bytes32 inputPolicyHash;
        bytes32 outputPolicyHash;
        AuditPolicy auditPolicy;
        ProofPolicy proofPolicy;
        uint256 deadline;
        uint256 deposit;
        TaskStatus status;
        bytes32 assignedTee;
        bytes32[] rveCommittee;
        bytes32 rdtDigest;
        bytes32 hReceipt;
        bytes32 tl1Root;
        bytes32 tl2Root;
        bytes32 outCommit;
        uint32 traceLength;
        uint32 groupCount;
        string encryptedResultUri;
    }

    uint256 public constant MIN_DEPOSIT = 0.01 ether;
    uint16 public constant MIN_CHALLENGE = 1;

    IRegistry public immutable registry;
    ICryptoVerifier public immutable verifier;
    PaymentContract public immutable payment;
    address public auditContract;
    uint256 public taskNonce;

    mapping(bytes32 => TaskRecord) private _tasks;
    mapping(bytes32 => uint32[]) private _challengeL1;
    mapping(bytes32 => uint32[]) private _challengeL2;
    mapping(bytes32 => uint32[]) private _challengeCritical;

    event AuditContractConfigured(address indexed auditContract);
    event TaskSubmitted(bytes32 indexed taskId, address indexed requester, bytes32 indexed vseId);
    event TaskAssigned(bytes32 indexed taskId, bytes32 indexed teeId, bytes32[] rveCommittee);
    event ResourceCertified(bytes32 indexed taskId, bytes32 indexed teeId, bytes32 rdtDigest);
    event TraceCommitted(
        bytes32 indexed taskId,
        bytes32 hReceipt,
        bytes32 tl1Root,
        bytes32 tl2Root,
        bytes32 outCommit
    );
    event TaskChallenged(
        bytes32 indexed taskId,
        bytes32 seed,
        uint32[] cL1,
        uint32[] cL2,
        uint32[] cCritical
    );
    event TaskStateChanged(bytes32 indexed taskId, TaskStatus indexed previousStatus, TaskStatus indexed newStatus);
    event TaskAccepted(bytes32 indexed taskId, ProofLevel securityLevel);
    event TaskRejected(bytes32 indexed taskId, bytes32 reason);
    event TaskCompleted(bytes32 indexed taskId, string resultUri);

    error UnknownTask(bytes32 taskId);
    error InvalidState(bytes32 taskId, TaskStatus expected, TaskStatus actual);
    error InvalidManifest(bytes32 reason);
    error InsufficientDeposit(uint256 required, uint256 provided);
    error NoEligibleTEE(bytes32 vseId);
    error NoEligibleRVECommittee(uint16 required);
    error OperatorSeparationViolation(bytes32 teeId, bytes32 rveId);
    error UnauthorizedExecutor(address caller);
    error InvalidCertificate(bytes32 taskId);
    error InvalidChallenge(bytes32 taskId);
    error AuditContractNotConfigured();

    modifier onlyAuditContract() {
        if (msg.sender != auditContract) revert AuditContractNotConfigured();
        _;
    }

    constructor(address registryAddress, address paymentAddress, address verifierAddress) {
        registry = IRegistry(registryAddress);
        payment = PaymentContract(paymentAddress);
        verifier = ICryptoVerifier(verifierAddress);
    }

    function setAuditContract(address auditAddress) external onlyOwner {
        if (auditAddress == address(0)) revert AuditContractNotConfigured();
        auditContract = auditAddress;
        emit AuditContractConfigured(auditAddress);
    }

    function submitTask(
        bytes32 vseId,
        bytes32 graphRoot,
        bytes32 refsRoot,
        bytes32 inputPolicyHash,
        bytes32 outputPolicyHash,
        AuditPolicy calldata auditPolicy,
        ProofPolicy calldata proofPolicy,
        uint256 deadline
    ) external payable nonReentrant returns (bytes32 taskId) {
        if (!registry.isActiveVSE(vseId)) revert InvalidManifest("inactive-vse");
        if (graphRoot == bytes32(0) || refsRoot == bytes32(0)) revert InvalidManifest("zero-root");
        if (deadline <= block.timestamp) revert InvalidManifest("deadline");
        if (msg.value < MIN_DEPOSIT) revert InsufficientDeposit(MIN_DEPOSIT, msg.value);
        if (proofPolicy.level != ProofLevel.DECRB) {
            if (auditPolicy.qL1 < MIN_CHALLENGE || auditPolicy.minAuditVotes == 0) {
                revert InvalidManifest("audit-policy");
            }
        }
        taskNonce++;
        taskId = keccak256(abi.encodePacked(msg.sender, block.chainid, block.number, taskNonce, vseId, graphRoot, refsRoot));
        TaskRecord storage record = _tasks[taskId];
        record.taskId = taskId;
        record.epoch = block.number;
        record.requester = msg.sender;
        record.vseId = vseId;
        record.graphRoot = graphRoot;
        record.refsRoot = refsRoot;
        record.inputPolicyHash = inputPolicyHash;
        record.outputPolicyHash = outputPolicyHash;
        record.auditPolicy = auditPolicy;
        record.proofPolicy = proofPolicy;
        record.deadline = deadline;
        record.deposit = msg.value;
        record.status = TaskStatus.Submitted;

        payment.depositForTask{value: msg.value}(taskId, msg.sender);
        emit TaskSubmitted(taskId, msg.sender, vseId);
        emit TaskStateChanged(taskId, TaskStatus.None, TaskStatus.Submitted);
    }

    function assignExecutor(bytes32 taskId, bytes32 seed) external onlyOwner {
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.Submitted);

        bytes32 teeId = _selectTEE(record.vseId, seed);
        bytes32[] memory committee = _selectRVECommittee(
            record.proofPolicy.minRveSigners == 0 ? 1 : record.proofPolicy.minRveSigners,
            teeId,
            seed
        );
        record.assignedTee = teeId;
        for (uint256 index = 0; index < committee.length; index++) {
            record.rveCommittee.push(committee[index]);
        }
        _transition(record, TaskStatus.Assigned);
        emit TaskAssigned(taskId, teeId, committee);
    }

    function certifyResource(bytes32 taskId, ResourceDeliveryToken calldata rdt) external {
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.Assigned);
        if (
            rdt.taskId != taskId
                || rdt.teeId != record.assignedTee
                || rdt.refsRoot != record.refsRoot
                || keccak256(bytes(rdt.codec)) != keccak256("rs-gf256")
                || rdt.n <= rdt.k
                || rdt.k == 0
        ) {
            revert InvalidCertificate(taskId);
        }
        bytes32 digest = sha256(
            abi.encode(
                "DEC-RB:RDT:v2",
                rdt.taskId,
                rdt.teeId,
                rdt.refsRoot,
                rdt.hBundle,
                rdt.n,
                rdt.k,
                rdt.signerBitmap
            )
        );
        bytes[] memory signerKeys = _selectedRveKeys(record, rdt.signerBitmap);
        if (
            !verifier.verifyRDT(
                digest,
                rdt.aggregatedSig,
                rdt.negativeMessagePoint,
                signerKeys,
                record.proofPolicy.minRveSigners
            )
        ) {
            revert InvalidCertificate(taskId);
        }
        record.rdtDigest = digest;
        _transition(record, TaskStatus.ResourceCertified);
        emit ResourceCertified(taskId, rdt.teeId, digest);
    }

    function commitTrace(
        bytes32 taskId,
        bytes32 hReceipt,
        bytes calldata potc,
        bytes calldata negativeMessagePoint,
        bytes32 tl1Root,
        bytes32 tl2Root,
        bytes32 outCommit,
        uint32 traceLength,
        uint32 groupCount
    ) external {
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.ResourceCertified);
        if (msg.sender != registry.teeAccount(record.assignedTee)) revert UnauthorizedExecutor(msg.sender);
        if (
            hReceipt == bytes32(0)
                || tl1Root == bytes32(0)
                || tl2Root == bytes32(0)
                || outCommit == bytes32(0)
                || traceLength == 0
                || groupCount == 0
        ) {
            revert InvalidCertificate(taskId);
        }
        bytes32 potcDigest = sha256(
            abi.encode(
                "DEC-RB:PoTC:v2",
                taskId,
                record.assignedTee,
                record.vseId,
                record.rdtDigest,
                hReceipt,
                tl1Root,
                tl2Root,
                outCommit,
                traceLength
            )
        );
        if (
            !verifier.verifyPoTC(
                potcDigest,
                potc,
                negativeMessagePoint,
                registry.teePublicKey(record.assignedTee)
            )
        ) revert InvalidCertificate(taskId);

        record.hReceipt = hReceipt;
        record.tl1Root = tl1Root;
        record.tl2Root = tl2Root;
        record.outCommit = outCommit;
        record.traceLength = traceLength;
        record.groupCount = groupCount;
        _transition(record, TaskStatus.TraceCommitted);
        emit TraceCommitted(taskId, hReceipt, tl1Root, tl2Root, outCommit);

        if (record.proofPolicy.level == ProofLevel.DECRB) {
            _transition(record, TaskStatus.Accepted);
            emit TaskAccepted(taskId, ProofLevel.DECRB);
        }
    }

    function generateChallenge(bytes32 taskId, bytes32 beaconValue) external {
        if (auditContract == address(0)) revert AuditContractNotConfigured();
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.TraceCommitted);
        if (record.proofPolicy.level == ProofLevel.DECRB) revert InvalidChallenge(taskId);
        bytes32 seed = sha256(
            abi.encode("DEC-RB:CHALLENGE:v2", beaconValue, record.hReceipt, taskId, record.tl1Root, record.tl2Root)
        );
        _challengeL1[taskId] = _sample(seed, uint256(record.auditPolicy.qL1), record.traceLength, "L1");
        _challengeL2[taskId] = _sample(seed, uint256(record.auditPolicy.qL2), record.groupCount, "L2");
        _challengeCritical[taskId] = _sample(seed, uint256(record.auditPolicy.qCritical), record.traceLength, "CRIT");
        _transition(record, TaskStatus.Challenged);
        emit TaskChallenged(taskId, seed, _challengeL1[taskId], _challengeL2[taskId], _challengeCritical[taskId]);
    }

    function aggregateAudit(bytes32 taskId, bytes calldata poseCertificate, bool accepted) external onlyAuditContract {
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.Challenged);
        if (poseCertificate.length < 32) revert InvalidCertificate(taskId);
        _transition(record, TaskStatus.AuditAggregated);
        if (accepted) {
            _transition(record, TaskStatus.Accepted);
            emit TaskAccepted(taskId, record.proofPolicy.level);
        } else {
            _transition(record, TaskStatus.Rejected);
            emit TaskRejected(taskId, keccak256(poseCertificate));
        }
    }

    function finalizeResult(bytes32 taskId, string calldata encryptedResultUri) external nonReentrant {
        TaskRecord storage record = _requireTask(taskId);
        _requireStatus(record, TaskStatus.Accepted);
        if (msg.sender != record.requester && msg.sender != owner()) revert UnauthorizedExecutor(msg.sender);
        address[] memory auditors = auditContract == address(0)
            ? new address[](0)
            : IAuditPayeeSource(auditContract).acceptedAuditors(taskId);
        (address[] memory payees, uint16[] memory basisPoints) = _paymentDistribution(record, auditors);
        record.encryptedResultUri = encryptedResultUri;
        _transition(record, TaskStatus.Completed);
        payment.releasePayment(taskId, payees, basisPoints);
        emit TaskCompleted(taskId, encryptedResultUri);
    }

    function dispute(bytes32 taskId, bytes calldata evidence) external {
        TaskRecord storage record = _requireTask(taskId);
        if (msg.sender != record.requester && msg.sender != owner()) revert UnauthorizedExecutor(msg.sender);
        payment.dispute(taskId, evidence);
        _transition(record, TaskStatus.Disputed);
    }

    function getTaskStatus(bytes32 taskId) external view returns (TaskStatus) {
        return _tasks[taskId].status;
    }

    function getTaskCore(bytes32 taskId)
        external
        view
        returns (
            address requester,
            bytes32 vseId,
            bytes32 graphRoot,
            bytes32 refsRoot,
            uint256 deadline,
            uint256 deposit,
            TaskStatus status
        )
    {
        TaskRecord storage record = _tasks[taskId];
        return (
            record.requester,
            record.vseId,
            record.graphRoot,
            record.refsRoot,
            record.deadline,
            record.deposit,
            record.status
        );
    }

    function getAssignedEntities(bytes32 taskId) external view returns (bytes32 teeId, bytes32[] memory rves) {
        TaskRecord storage record = _tasks[taskId];
        return (record.assignedTee, record.rveCommittee);
    }

    function getTraceRoots(bytes32 taskId)
        external
        view
        returns (bytes32 tl1Root, bytes32 tl2Root, uint32 traceLength, uint32 groupCount)
    {
        TaskRecord storage record = _tasks[taskId];
        return (record.tl1Root, record.tl2Root, record.traceLength, record.groupCount);
    }

    function auditPolicyOf(bytes32 taskId)
        external
        view
        returns (uint16 qL1, uint16 qL2, uint16 qCritical, uint16 minAuditVotes)
    {
        AuditPolicy storage policy = _tasks[taskId].auditPolicy;
        return (policy.qL1, policy.qL2, policy.qCritical, policy.minAuditVotes);
    }

    function proofLevelOf(bytes32 taskId) external view returns (uint8) {
        return uint8(_tasks[taskId].proofPolicy.level);
    }

    function minAuditorsOf(bytes32 taskId) external view returns (uint16) {
        return _tasks[taskId].proofPolicy.minAuditors;
    }

    function getChallenges(bytes32 taskId)
        external
        view
        returns (uint32[] memory cL1, uint32[] memory cL2, uint32[] memory cCritical)
    {
        return (_challengeL1[taskId], _challengeL2[taskId], _challengeCritical[taskId]);
    }

    function _requireTask(bytes32 taskId) private view returns (TaskRecord storage record) {
        record = _tasks[taskId];
        if (record.status == TaskStatus.None) revert UnknownTask(taskId);
    }

    function _requireStatus(TaskRecord storage record, TaskStatus expected) private view {
        if (record.status != expected) revert InvalidState(record.taskId, expected, record.status);
    }

    function _transition(TaskRecord storage record, TaskStatus next) private {
        if (uint8(next) <= uint8(record.status)) revert InvalidState(record.taskId, next, record.status);
        TaskStatus previous = record.status;
        record.status = next;
        emit TaskStateChanged(record.taskId, previous, next);
    }

    function _selectTEE(bytes32 vseId, bytes32 seed) private view returns (bytes32 teeId) {
        bytes32[] memory teeIds = registry.listTEEIds();
        if (teeIds.length == 0) revert NoEligibleTEE(vseId);
        for (uint256 attempt = 0; attempt < teeIds.length; attempt++) {
            bytes32 candidate = teeIds[uint256(keccak256(abi.encode(seed, "TEE", attempt))) % teeIds.length];
            if (registry.isActiveTEE(candidate) && registry.teeVseId(candidate) == vseId) {
                return candidate;
            }
        }
        revert NoEligibleTEE(vseId);
    }

    function _selectRVECommittee(
        uint16 required,
        bytes32 teeId,
        bytes32 seed
    ) private view returns (bytes32[] memory committee) {
        bytes32[] memory rveIds = registry.listRVEIds();
        committee = new bytes32[](required);
        uint256 selected;
        bytes32 teeOperatorId = registry.teeOperator(teeId);
        for (uint256 attempt = 0; attempt < rveIds.length * 3 && selected < required; attempt++) {
            bytes32 candidate = rveIds[uint256(keccak256(abi.encode(seed, "RVE", attempt))) % rveIds.length];
            if (!registry.isActiveRVE(candidate)) continue;
            if (registry.rveOperator(candidate) == teeOperatorId) {
                revert OperatorSeparationViolation(teeId, candidate);
            }
            bool duplicate;
            for (uint256 cursor = 0; cursor < selected; cursor++) {
                if (committee[cursor] == candidate) duplicate = true;
            }
            if (!duplicate) {
                committee[selected] = candidate;
                selected++;
            }
        }
        if (selected < required) revert NoEligibleRVECommittee(required);
    }

    function _selectedRveKeys(TaskRecord storage record, bytes calldata bitmap)
        private
        view
        returns (bytes[] memory keys)
    {
        uint256 committeeSize = record.rveCommittee.length;
        if (bitmap.length != (committeeSize + 7) / 8) revert InvalidCertificate(record.taskId);
        uint256 selected;
        for (uint256 index = 0; index < committeeSize; index++) {
            if (_bitSet(bitmap, index)) selected++;
        }
        if (committeeSize % 8 != 0) {
            uint8 allowed = uint8((1 << (committeeSize % 8)) - 1);
            if ((uint8(bitmap[bitmap.length - 1]) & ~allowed) != 0) revert InvalidCertificate(record.taskId);
        }
        keys = new bytes[](selected);
        uint256 cursor;
        for (uint256 index = 0; index < committeeSize; index++) {
            if (!_bitSet(bitmap, index)) continue;
            keys[cursor] = registry.rvePublicKey(record.rveCommittee[index]);
            cursor++;
        }
    }

    function _bitSet(bytes calldata bitmap, uint256 index) private pure returns (bool) {
        return (uint8(bitmap[index / 8]) & uint8(1 << (index % 8))) != 0;
    }

    function _sample(
        bytes32 seed,
        uint256 requested,
        uint32 population,
        string memory domain
    ) private pure returns (uint32[] memory result) {
        if (population == 0) revert InvalidChallenge(bytes32(0));
        uint256 count = requested > population ? population : requested;
        result = new uint32[](count);
        bool[] memory used = new bool[](population);
        uint256 selected;
        uint256 attempt;
        while (selected < count) {
            uint32 candidate = uint32(uint256(keccak256(abi.encode(seed, domain, attempt))) % population);
            attempt++;
            if (used[candidate]) continue;
            used[candidate] = true;
            result[selected] = candidate;
            selected++;
        }
    }

    function _paymentDistribution(TaskRecord storage record, address[] memory auditors)
        private
        view
        returns (address[] memory payees, uint16[] memory basisPoints)
    {
        uint256 rveCount = record.rveCommittee.length;
        uint256 auditorCount = auditors.length;
        payees = new address[](1 + rveCount + auditorCount);
        basisPoints = new uint16[](payees.length);
        payees[0] = registry.teeAccount(record.assignedTee);
        basisPoints[0] = 5_000;
        uint16 rveShare = rveCount == 0 ? 0 : uint16(3_000 / rveCount);
        for (uint256 index = 0; index < rveCount; index++) {
            payees[1 + index] = registry.rveAccount(record.rveCommittee[index]);
            basisPoints[1 + index] = rveShare;
        }
        uint16 auditorShare = auditorCount == 0 ? 0 : uint16(2_000 / auditorCount);
        for (uint256 index = 0; index < auditorCount; index++) {
            payees[1 + rveCount + index] = auditors[index];
            basisPoints[1 + rveCount + index] = auditorShare;
        }
    }
}
