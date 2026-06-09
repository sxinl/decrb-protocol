#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { Logger, ChainClient } from "@decrb/node-common";
import { envHex } from "@decrb/shared";

import { RVEChainClient } from "./chain-client.ts";
import { RDTGenerator } from "./rdt-generator.ts";
import { ResourceVerifier } from "./resource-verify.ts";
import { RVECore } from "./rve-core.ts";

const log = new Logger("rve");

async function main(): Promise<void> {
  const rveId = envHex("RVE_ID");
  const refsRoot = envHex("REFS_ROOT");
  const cryptoBackend = process.env.CRYPTO_BACKEND === "mcl" ? "mcl" : "research";
  if (process.env.SECURE_EXPERIMENT === "1" && cryptoBackend !== "mcl") {
    throw new Error("SECURE_EXPERIMENT=1 requires CRYPTO_BACKEND=mcl");
  }
  if (process.env.SECURE_EXPERIMENT === "1" && process.env.BLS_SECRET_KEY) {
    throw new Error("Secure mode forbids BLS_SECRET_KEY; use an enclave encrypted BLS_SECRET_KEY_FILE");
  }
  const blsSecretKey = process.env.BLS_SECRET_KEY_FILE
    ? (await readFile(process.env.BLS_SECRET_KEY_FILE, "utf8")).trim() as `0x${string}`
    : process.env.BLS_SECRET_KEY as `0x${string}` | undefined;
  const client = await ChainClient.fromEnvironment((options) => new RVEChainClient(options, rveId), log);
  await client.assertNetwork();
  const core = new RVECore({
    verifier: new ResourceVerifier(process.env.RESOURCE_PROVIDER_URL ?? "http://127.0.0.1:9100"),
    rdtGenerator: new RDTGenerator(
      rveId,
      process.env.RVE_RESEARCH_KEY ?? "change-me-rve",
      Number(process.env.RVE_REGISTRY_INDEX ?? "0"),
      Number(process.env.RVE_REGISTRY_SIZE ?? "1"),
      cryptoBackend,
      blsSecretKey,
    ),
    chainClient: client,
    sid: process.env.RESOURCE_SID ?? "demo-resource",
    version: process.env.RESOURCE_VERSION ?? "v1",
    refsRoot,
    rdtOutputPath: process.env.RDT_OUTPUT_PATH ?? "./runtime-data/rdt.json",
    ...(process.env.RVE_COORDINATOR_URL ? { coordinatorUrl: process.env.RVE_COORDINATOR_URL } : {}),
    logger: log.child("core"),
  });

  const command = process.argv[2] ?? "listen";
  if (command === "certify") {
    await core.certify(envHex("TASK_ID"), envHex("TEE_ID"));
  } else {
    client.listenTaskAssigned((taskId, teeId, committee, committeeIndex) =>
      core.certify(taskId, teeId, committee, committeeIndex));
    log.info("listening for TaskAssigned", { rveId });
  }
}

main().catch((error) => {
  log.error("rve failed", { error: String(error) });
  process.exitCode = 1;
});
