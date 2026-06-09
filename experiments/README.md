# Experiment Checklist

Use immutable run directories named by UTC timestamp and Git commit. Each run should contain:

- `run.json`: hardware/software versions, topology, parameters and random seed
- `chain-metrics.jsonl`: block, gas and throughput samples
- `node-*.jsonl`: structured logs
- `attestation.json`: Quote hashes, QVL result, measurements and collateral times
- `faults.jsonl`: injected crash/Byzantine events
- `summary.json`: latency percentiles, throughput, detection and rejection rates

Primary tables should separate:

1. Baseline `research` profile results.
2. Real mcl-only overhead.
3. SGX + DCAP + RA-TLS overhead.
4. Multi-node QBFT end-to-end results.
5. Negative and fault-injection results.

Never merge research-adapter observations into the secure-profile aggregate.
