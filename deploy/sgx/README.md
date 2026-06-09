# SGX measured workload boundary

For a secure experiment, the signed Gramine application must contain all of:

- `deploy/sgx/run-tee.sh` or `deploy/sgx/run-rve.sh`
- Node.js and the corresponding TypeScript node code
- `packages/shared`
- `shared/build-secure/decrb-bls`
- the RA-TLS client/server and secret-provisioning code used by that role

Do not measure only `secure/ratls/decrb-ratls-proxy`. That proves the proxy identity,
not the TEE-E/RVE computation.

Build separate production manifests named `decrb-tee` and `decrb-rve`, set
`sgx.debug = false`, use fixed `loader.argv`, explicitly allow only required
environment variables, and mount `/run/decrb-secrets` as enclave-private storage.
Provision `ethereum.key` and `bls.key` only after successful attestation.

Validate each rendered manifest with:

```bash
gramine-manifest --check decrb-tee.manifest.template decrb-tee.manifest
gramine-sgx-sign --manifest decrb-tee.manifest --output decrb-tee.manifest.sgx \
  --key /secure/offline/enclave-key.pem
gramine-sgx-sigstruct-view decrb-tee.sig
```

The exact filesystem mounts depend on the pinned Node.js, Gramine and Linux
distribution. Generate and validate the final manifests on the SGX host; archive
the templates, rendered manifests, SIGSTRUCTs and measurements with each run.
