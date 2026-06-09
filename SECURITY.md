# Security Claim Matrix

| Component | Research profile | Secure profile | Evidence required in paper |
|---|---|---|---|
| RDT / PoTC signatures | Deterministic hash adapter | mcl BLS12-381, PoP, EIP-2537 verification | mcl commit, vectors, gas, invalid-signature tests |
| TEE identity | Hashed metadata | SGX ECDSA Quote verified by DCAP QVL | Quote hash, TCB status, MRENCLAVE/MRSIGNER |
| Node channel | HTTP | Mutual Gramine RA-TLS, TLS 1.3 | rejected measurement/debug/outdated-TCB runs |
| Chain consensus | Deprecated Clique baseline | Four-validator Besu QBFT | validator placement, fault runs, finality latency |
| RVE aggregation | Software hash | G1 share aggregation; registered G2 keys | PoP, rogue-key and malformed-point rejection |
| PoSE-Lite | Software simulation | Real BLS/DCAP/RA-TLS path | opening detection experiments |
| PoSE-Enhanced | Research local proof | Fail closed without external verifier | circuit, verifier contract, soundness tests |

## Mandatory Production Rules

1. Set `SECURE_EXPERIMENT=1` and `CRYPTO_BACKEND=mcl`.
2. Never set Gramine `RA_TLS_ALLOW_*_INSECURE` variables.
3. Use `sgx.debug = false`; record `MRENCLAVE`, `MRSIGNER`, `ISV_PROD_ID`, `ISV_SVN`.
4. Run TEE-E/RVE, `decrb-bls`, and RA-TLS endpoint in the same measured Gramine application. A proxy-only enclave is not a TEE computation claim.
5. Provision `PRIVATE_KEY_FILE` and `BLS_SECRET_KEY_FILE` after successful RA-TLS attestation. Plain environment variables are rejected in secure mode.
6. Put TEE, RVE operators, auditors, DCAP verifiers, and QBFT validators under documented administrative separation.
7. Retain raw Quote hashes, QVL result, collateral timestamps, software commits, manifests, signed enclave measurements, and JSONL experiment logs.
8. Treat `CONFIG_NEEDED`, `OUT_OF_DATE`, debug enclaves, expired collateral, replayed evidence, and measurement mismatch as failures in the primary experiment.

## Cryptographic Construction

The production backend uses BLS12-381 signatures in G1 and public keys in G2. A protocol digest is interpreted as an Fp element and mapped with the EIP-2537 `MAP_FP_TO_G1` operation. This is a domain-separated protocol construction, not a claim of byte-for-byte compatibility with an IETF BLS ciphersuite. The exact construction and encodings must be described in the paper.
