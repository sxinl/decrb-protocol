# Protocol Specification

## Evidence Chain

1. DEC-RB binds `taskId`, `teeId`, `refsRoot`, resource bundle root, erasure parameters, and RVE signer bitmap into an RDT.
2. PoTC binds `taskId`, `TEEID`, `VSEID`, `leaseId`, RDT digest, `TL1_root`, `TL2_root`, `outCommit`, and sequence number into a TEE-E receipt.
3. PoSE-Lite opens sampled trace events with L1 Merkle paths and state/resource/dependency openings.
4. PoSE-Enhanced adds L2 group-root openings and mandatory local proofs for critical events.

## Contract State Machine

`None -> Submitted -> Assigned -> ResourceCertified -> TraceCommitted -> Challenged -> AuditAggregated -> Accepted -> Completed`

DEC-RB-only tasks skip challenge/audit after `TraceCommitted` and become `Accepted`.

Rejected and disputed tasks are terminal for payment release.

## Deterministic VSE

The software VSE supports `Identity`, `Hash`, `Concat`, `Xor`, `LinearInt8`, and `ReLUInt8`. The C++ enclave files expose the same boundary for SGX/Open Enclave replacement.

For every event:

```text
event = (i, op_i, dep_i, inRoot_i, outRoot_i, S_{i-1}, S_i, resourceToken_i, criticality_i)
h_i = H(canonical(event))
TL1_root = MerkleRoot(h_1 ... h_N)
TL2_root = MerkleRoot(groupRoot_1 ... groupRoot_g)
```

## Security Profiles

The repository separates local regression code from production security code:

- `research` uses deterministic signatures and `ResearchCryptoVerifier`.
- `secure` uses mcl BLS12-381, EIP-2537, PoP registration, DCAP evidence quorum, and Gramine RA-TLS.
- RDT signatures cover the complete assigned-committee bitmap. The untrusted coordinator aggregates G1 shares; the contract derives the aggregate G2 key from registry entries.
- PoTC is signed by the attested TEE's registered BLS key.
- `PoSE-Enhanced` fails closed unless a real `ILocalProofVerifier` is configured.

The research profile can execute all three interaction paths. This validates state-machine
and node orchestration behavior only; it does not turn the research local-proof adapter
into a production proof system.

Transcript hashes remain stable across profiles. Secure TypeScript code computes the exact Solidity `abi.encode` digest before invoking `decrb-bls`.
