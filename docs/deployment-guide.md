# Secure Deployment Guide

## 1. Recommended Physical Layout

Primary experiments should use at least:

| Role | Count | Separation |
|---|---:|---|
| Besu QBFT validator | 4 | Four administrative or VM failure domains |
| RPC / experiment controller | 1 | Not a validator |
| SGX TEE-E | 1+ | Different operator from every selected RVE |
| SGX RVE | 3+ | At least three operators |
| Auditor | 3+ | Separate from TEE/RVE |
| DCAP evidence verifier | 3 | Threshold 2-of-3; separate from TEE/RVE |

The same physical host may run a validator and a protocol role only in secondary cost experiments. Report all co-location.

Open only the private/VPN addresses:

- Besu P2P: TCP/UDP 30303
- Besu RPC: TCP 8545, controller subnet only
- RA-TLS resource and coordinator endpoints: selected experiment ports
- PCCS: DCAP verifier/SGX hosts only

## 2. SGX Host Preparation

Use DCAP-capable Intel SGX hardware with Flexible Launch Control, production enclaves, Ubuntu 24.04 LTS or another Gramine-supported Linux distribution.

Verify:

```bash
test -e /dev/sgx_enclave
test -e /dev/sgx_provision
sudo systemctl status aesmd
```

Install the Intel SGX DCAP runtime/QVL/PCCS components matched to the platform and install Gramine with DCAP enabled. Follow the current official instructions:

- https://gramine.readthedocs.io/en/latest/installation.html
- https://github.com/intel/SGXDataCenterAttestationPrimitives

Do not enable debug enclave or outdated-TCB overrides.

## 3. Build mcl BLS12-381

Pin and record an mcl commit:

```bash
git clone https://github.com/herumi/mcl.git third_party/mcl
cd third_party/mcl
git checkout <recorded-commit>
make -j"$(nproc)" lib/libmcl.a MCL_STATIC_CODE=1
cd ../..

cmake -S shared -B shared/build-secure \
  -DCMAKE_BUILD_TYPE=Release \
  -DDECRB_ENABLE_MCL=ON \
  -DDECRB_ALLOW_INSECURE_TEST_BACKEND=OFF \
  -DMCL_ROOT="$PWD/third_party/mcl"
cmake --build shared/build-secure --parallel
shared/build-secure/decrb-bls keygen
```

The secure build intentionally fails when `MCL_ROOT` or `libmcl.a` is absent.

## 4. Build and Sign RA-TLS

Build Gramine with DCAP support or point `GRAMINE_RATLS_ROOT` at an installation containing `ra_tls_attest` and `ra_tls_verify_dcap`.

```bash
export GRAMINE_RATLS_ROOT=/opt/gramine
export SGX_SIGNER_KEY=/secure/offline/enclave-key.pem
export RATLS_MODE=server
export RATLS_LISTEN_ENDPOINT='0.0.0.0:9443'
export RATLS_REMOTE_ENDPOINT='127.0.0.1:9100'
export PEER_MRENCLAVE='<64-hex-client-measurement>'
export PEER_MRSIGNER='<64-hex-client-signer>'
export PEER_ISV_PROD_ID='1'
export PEER_ISV_SVN='1'
bash secure/ratls/build-ratls.sh
```

Run with:

```bash
gramine-sgx secure/ratls/runtime/decrb-ratls server \
  --listen 0.0.0.0:9443 --upstream 127.0.0.1:9100
```

The signed manifest bakes in the accepted peer measurements. Generate a distinct signed manifest for each trust relationship. The proxy rejects all `RA_TLS_ALLOW_*_INSECURE` overrides.

For a full TEE claim, run the TEE-E/RVE application, `decrb-bls`, and RA-TLS endpoint in one measured Gramine application. Provision the files below only after successful attestation, following Gramine's `CI-Examples/ra-tls-secret-prov` pattern:

```text
/run/decrb-secrets/ethereum.key
/run/decrb-secrets/bls.key
```

Configure:

```bash
export SECURE_EXPERIMENT=1
export CRYPTO_BACKEND=mcl
export PRIVATE_KEY_FILE=/run/decrb-secrets/ethereum.key
export BLS_SECRET_KEY_FILE=/run/decrb-secrets/bls.key
export DECRB_BLS_CLI=/decrb/bin/decrb-bls
```

Inline `PRIVATE_KEY` and `BLS_SECRET_KEY` are rejected in secure mode.

## 5. Generate Besu QBFT

Docker is required on the controller:

```powershell
npm run network:qbft:generate
npm run network:qbft:up
```

This creates four validator keys and a genesis with Prague active from time zero, enabling EIP-2537. Never reuse generated validator keys outside the isolated experiment.

For separate machines, copy only `genesis.json` and that machine's own `key`/`key.pub`. Replace the Docker service-name bootnode address with validator 1's private IP. Do not copy all validator private keys to every host.

Check:

```bash
curl -s -X POST http://127.0.0.1:8545 \
  -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","method":"qbft_getValidatorsByBlockNumber","params":["latest"],"id":1}'
```

## 6. Deploy Secure Contracts

Fund the deployer on the private chain, then:

```bash
export RPC_URL=http://127.0.0.1:8545
export CHAIN_ID=1337
export PRIVATE_KEY=<deployer-key>
export SECURE_CRYPTO=1
export DCAP_VERIFIER_ADDRESSES=0xVerifier1,0xVerifier2,0xVerifier3
export DCAP_VERIFIER_THRESHOLD=2
npm run contracts:deploy:secure
```

The output `config/contract-addresses.json` must contain `"secureMode": true`.

## 7. Register Attested Entities

For every TEE/RVE:

1. Establish RA-TLS and run DCAP QVL.
2. Reject non-OK QVL status in the primary experiment.
3. Hash the raw Quote and record collateral/time/TCB metadata.
4. Have at least the configured DCAP verifier threshold sign `AttestationRegistry.evidenceDigest`.
5. Submit the evidence.
6. Call `registerTEESecure` or `registerRVESecure` with the mcl G2 public key, PoP, negative PoP message point, RA-TLS report-data hash, and evidence ID.
7. Activate only after on-chain evidence is valid.

The RA-TLS report data binds the TLS key. The verifier must also obtain a registration statement signed over `(entityId, account, BLS public key)` inside that attested channel.

## 8. Start Multi-RVE Aggregation

The coordinator is untrusted and should listen on loopback:

```bash
export SECURE_EXPERIMENT=1
export RVE_COORDINATOR_PORT=9300
npm run start:rve-coordinator
```

Expose port 9300 only through an RA-TLS server proxy. Each RVE connects through its local RA-TLS client proxy and sets:

```bash
export RVE_COORDINATOR_URL=http://127.0.0.1:<local-ratls-client-port>
```

All assigned RVE members sign the same full-committee bitmap. The coordinator aggregates G1 shares; the contract reconstructs the aggregate G2 key from registered keys and verifies the pairing.

## 9. Reproducibility Artifacts

Archive for every run:

- Git commit and dirty-tree patch
- mcl, Gramine, DCAP, Besu, compiler and kernel versions
- Genesis, contract addresses, validator public keys
- Signed Gramine manifests, MRENCLAVE/MRSIGNER/ISV values
- Quote hashes, QVL status, collateral issue/expiry time
- Task/resource seeds and policy files
- JSONL chain metrics and application logs
- Negative-test outcomes and crash/fault schedule

Start chain collection with:

```bash
npm run metrics:chain
```

## 10. Required Negative Tests

At minimum test and report:

- Invalid BLS signature and malformed point
- Rogue-key registration without valid PoP
- RVE bitmap/signature mismatch and equivocation
- Quote replay, expired evidence and wrong entity binding
- MRENCLAVE/MRSIGNER/ISV mismatch
- Debug enclave and non-OK TCB status
- Wrong operator separation
- One crashed RVE; one Byzantine coordinator
- One stopped QBFT validator and two stopped validators
- RA-TLS downgrade/plain-HTTP attempt

`PoSE-Enhanced` must remain disabled until a real local-proof verifier is deployed.
