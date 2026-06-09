#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { ChainClient, Logger } from "@decrb/node-common";
import { envHex, hexToBytes } from "@decrb/shared";

import { TEEEChainClient } from "./chain-client.ts";
import { EnclaveRuntime } from "./enclave-runtime.ts";
import { OpeningServer } from "./opening-server.ts";
import { TEECore } from "./tee-core.ts";

const log = new Logger("tee-e");

async function main(): Promise<void> {
  const teeId = envHex("TEE_ID");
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
  const client = await ChainClient.fromEnvironment((options) => new TEEEChainClient(options, teeId), log);
  await client.assertNetwork();
  const signingKey = process.env.TEE_RESEARCH_KEY ?? "change-me-tee";
  const runtime = new EnclaveRuntime();
  new OpeningServer(runtime, signingKey, Number(process.env.TEE_OPENING_PORT ?? "9200")).start();
  const core = new TEECore({
    teeId,
    vseId: envHex("VSE_ID"),
    refsRoot: envHex("REFS_ROOT"),
    graphPath: process.env.TASK_GRAPH_PATH ?? "./config/sample-task.json",
    rdtPath: process.env.RDT_PATH ?? "./runtime-data/rdt.json",
    ...(process.env.RDT_URL ? { rdtUrl: process.env.RDT_URL } : {}),
    signingKey,
    input: hexToBytes((process.env.INPUT_HEX ?? "0x01020304") as `0x${string}`),
    chainClient: client,
    runtime,
    cryptoBackend,
    ...(blsSecretKey ? { blsSecretKey } : {}),
    submitChallengesOnChain: process.env.TEE_SUBMIT_OPENINGS === "1",
    logger: log.child("core"),
  });

  if (process.argv[2] === "execute") {
    await core.executeAndCommit(envHex("TASK_ID"));
  } else {
    client.listenResourceCertified((taskId) => core.executeAndCommit(taskId));
    client.listenChallenge((taskId, l1, l2, critical) => core.answerChallenge(taskId, l1, l2, critical));
    log.info("listening for ResourceCertified and TaskChallenged", { teeId });
  }
}

main().catch((error) => {
  log.error("tee-e failed", { error: String(error) });
  process.exitCode = 1;
});
