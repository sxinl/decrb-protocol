#!/usr/bin/env node
import { ChainClient, Logger } from "@decrb/node-common";
import { envHex } from "@decrb/shared";

import { AuditEngine } from "./audit-engine.ts";
import { AuditChainClient } from "./chain-client.ts";
import { ProofVerifier } from "./proof-verifier.ts";
import { TraceVerifier } from "./trace-verifier.ts";
import { VoteAggregator } from "./vote-aggregator.ts";

const log = new Logger("audit-verifier");

async function main(): Promise<void> {
  const auditorId = envHex("AUDITOR_ID");
  const client = await ChainClient.fromEnvironment((options) => new AuditChainClient(options), log);
  await client.assertNetwork();
  const engine = new AuditEngine({
    chainClient: client,
    traceVerifier: new TraceVerifier(),
    proofVerifier: new ProofVerifier(),
    voteAggregator: new VoteAggregator(auditorId, process.env.AUDITOR_RESEARCH_KEY ?? "change-me-auditor"),
    teeOpeningUrl: process.env.TEE_OPENING_URL ?? "http://127.0.0.1:9200",
    localProofKey: process.env.TEE_RESEARCH_KEY ?? "change-me-tee",
    autoAggregate: process.env.AUTO_AGGREGATE === "1",
    logger: log.child("engine"),
  });
  client.listenChallenge((taskId, cL1, cL2, cCritical) => engine.audit(taskId, cL1, cL2, cCritical));
  log.info("listening for TaskChallenged", { auditorId });
}

main().catch((error) => {
  log.error("audit verifier failed", { error: String(error) });
  process.exitCode = 1;
});
