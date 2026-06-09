// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./libs/Ownable.sol";
import "./libs/ReentrancyGuard.sol";

/// @title DEC-RB Payment and Dispute Escrow
contract PaymentContract is Ownable, ReentrancyGuard {
    struct Escrow {
        address requester;
        uint256 balance;
        bool released;
        bool disputed;
    }

    mapping(bytes32 => Escrow) private _escrows;
    address public taskContract;

    event TaskContractConfigured(address indexed taskContract);
    event Deposited(bytes32 indexed taskId, address indexed requester, uint256 amount);
    event PaymentReleased(bytes32 indexed taskId, uint256 totalAmount);
    event Refunded(bytes32 indexed taskId, address indexed requester, uint256 amount);
    event DisputeStarted(bytes32 indexed taskId, address indexed claimant, bytes32 evidenceHash);

    error OnlyTaskContract(address caller);
    error InvalidEscrow(bytes32 taskId);
    error EscrowLocked(bytes32 taskId);
    error InvalidDistribution();
    error TransferFailed(address recipient, uint256 amount);

    modifier onlyTaskContract() {
        if (msg.sender != taskContract) revert OnlyTaskContract(msg.sender);
        _;
    }

    function setTaskContract(address newTaskContract) external onlyOwner {
        if (newTaskContract == address(0)) revert InvalidDistribution();
        taskContract = newTaskContract;
        emit TaskContractConfigured(newTaskContract);
    }

    function depositForTask(bytes32 taskId, address requester) external payable onlyTaskContract {
        Escrow storage escrow = _escrows[taskId];
        if (escrow.requester != address(0) || msg.value == 0) revert InvalidEscrow(taskId);
        escrow.requester = requester;
        escrow.balance = msg.value;
        emit Deposited(taskId, requester, msg.value);
    }

    function releasePayment(
        bytes32 taskId,
        address[] calldata payees,
        uint16[] calldata basisPoints
    ) external onlyTaskContract nonReentrant {
        Escrow storage escrow = _escrows[taskId];
        if (escrow.requester == address(0)) revert InvalidEscrow(taskId);
        if (escrow.released || escrow.disputed) revert EscrowLocked(taskId);
        if (payees.length != basisPoints.length) revert InvalidDistribution();

        uint256 total = escrow.balance;
        uint256 paid;
        for (uint256 index = 0; index < payees.length; index++) {
            if (payees[index] == address(0)) revert InvalidDistribution();
            uint256 amount = (total * basisPoints[index]) / 10_000;
            paid += amount;
            _sendValue(payees[index], amount);
        }
        if (paid > total) revert InvalidDistribution();
        uint256 remainder = total - paid;
        escrow.balance = 0;
        escrow.released = true;
        _sendValue(escrow.requester, remainder);
        emit PaymentReleased(taskId, total);
    }

    function refund(bytes32 taskId, uint256 amount) external onlyTaskContract nonReentrant {
        Escrow storage escrow = _escrows[taskId];
        if (escrow.requester == address(0) || amount > escrow.balance) revert InvalidEscrow(taskId);
        escrow.balance -= amount;
        _sendValue(escrow.requester, amount);
        emit Refunded(taskId, escrow.requester, amount);
    }

    function dispute(bytes32 taskId, bytes calldata evidence) external {
        Escrow storage escrow = _escrows[taskId];
        if (escrow.requester == address(0) || escrow.released) revert InvalidEscrow(taskId);
        escrow.disputed = true;
        emit DisputeStarted(taskId, msg.sender, keccak256(evidence));
    }

    function balanceOfTask(bytes32 taskId) external view returns (uint256) {
        return _escrows[taskId].balance;
    }

    function escrowOf(bytes32 taskId) external view returns (Escrow memory) {
        return _escrows[taskId];
    }

    function _sendValue(address recipient, uint256 amount) private {
        if (amount == 0) return;
        (bool success, ) = payable(recipient).call{value: amount}("");
        if (!success) revert TransferFailed(recipient, amount);
    }
}
