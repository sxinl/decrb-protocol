#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { Logger } from "@decrb/node-common";
import { ChainClient } from "@decrb/node-common";
import { hashObject, parseSecurityProfile, type TaskGraph } from "@decrb/shared";

import { RequesterChainClient } from "./chain-client.ts";
import { TaskBuilder } from "./task-builder.ts";

const log = new Logger("requester");

async function main(): Promise<void> {
  const command = process.argv[2] ?? "help";
  if (command === "submit-task") {
    const graphPath = process.argv[3] ?? "./config/sample-task.json";
    const refsRoot = (process.argv[4] ?? hashObject({ sample: "resource-bundle" })) as `0x${string}`;
    const profile = parseSecurityProfile(process.argv[5]);
    const graph = JSON.parse(await readFile(graphPath, "utf8")) as TaskGraph;
    const manifest = new TaskBuilder().build({
      vseId: (process.env.VSE_ID ?? "0x7673655f76310000000000000000000000000000000000000000000000000000") as `0x${string}`,
      graph,
      refsRoot,
      profile,
      minRveSigners: Number(process.env.MIN_RVE_SIGNERS ?? "1"),
      minAuditors: Number(process.env.MIN_AUDITORS ?? (profile === "basic" ? "0" : "1")),
    });
    const client = await ChainClient.fromEnvironment((options) => new RequesterChainClient(options), log);
    await client.assertNetwork();
    const taskId = await client.submitTask(manifest);
    log.info("task submitted", { taskId, profile, graphRoot: manifest.graphRoot });
  } else {
    console.log("Usage: decrb-requester submit-task [graph.json] [refsRoot] [basic|lite|enhanced]");
  }
}

main().catch((error) => {
  log.error("requester failed", { error: String(error) });
  process.exitCode = 1;
});
