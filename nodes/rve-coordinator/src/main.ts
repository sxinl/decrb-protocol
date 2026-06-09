#!/usr/bin/env node
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { ChainClient, Logger, type ChainClientOptions } from "@decrb/node-common";
import {
  MclBlsCli,
  bitmapFromIndices,
  type Hex,
  type ResourceDeliveryPackage,
  type ResourceDeliveryToken,
} from "@decrb/shared";

interface RveVote extends ResourceDeliveryPackage {
  signerId: Hex;
  committeeIndex: number;
}

interface PendingCertificate {
  committee: Hex[];
  votes: Map<number, RveVote>;
  template: ResourceDeliveryToken;
  resourceBase64: string;
  resourceSha256: Hex;
  submitted: boolean;
}

class CoordinatorChainClient extends ChainClient {
  async committee(taskId: Hex): Promise<Hex[]> {
    const [, rves] = await this.task.getAssignedEntities(taskId) as [Hex, Hex[]];
    return rves;
  }

  async submit(token: ResourceDeliveryToken): Promise<void> {
    await this.sendPrepared(this.task.certifyResource(token.taskId, [
      token.taskId,
      token.teeId,
      token.refsRoot,
      token.hBundle,
      token.codec,
      token.n,
      token.k,
      token.aggregatedSig,
      token.signerBitmap,
      token.negativeMessagePoint,
    ]));
  }
}

const log = new Logger("rve-coordinator");
const pending = new Map<Hex, PendingCertificate>();
const completed = new Map<Hex, ResourceDeliveryPackage>();
const mcl = new MclBlsCli();

function send(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

async function readJson<T>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk);
    length += buffer.length;
    if (length > 1024 * 1024) throw new Error("request body exceeds 1 MiB");
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function sameCertificate(left: ResourceDeliveryToken, right: ResourceDeliveryToken): boolean {
  return left.taskId.toLowerCase() === right.taskId.toLowerCase()
    && left.teeId.toLowerCase() === right.teeId.toLowerCase()
    && left.refsRoot.toLowerCase() === right.refsRoot.toLowerCase()
    && left.hBundle.toLowerCase() === right.hBundle.toLowerCase()
    && left.n === right.n
    && left.k === right.k
    && left.signerBitmap.toLowerCase() === right.signerBitmap.toLowerCase()
    && left.negativeMessagePoint.toLowerCase() === right.negativeMessagePoint.toLowerCase();
}

async function acceptVote(client: CoordinatorChainClient, vote: RveVote): Promise<{ complete: boolean }> {
  if (!Number.isInteger(vote.committeeIndex) || vote.committeeIndex < 0) {
    throw new Error("invalid committee index");
  }
  let state = pending.get(vote.token.taskId);
  if (!state) {
    const committee = await client.committee(vote.token.taskId);
    if (committee.length === 0) throw new Error("task has no assigned RVE committee");
    const expectedBitmap = bitmapFromIndices(
      Array.from({ length: committee.length }, (_, index) => index),
      committee.length,
    );
    if (vote.token.signerBitmap.toLowerCase() !== expectedBitmap.toLowerCase()) {
      throw new Error("secure RDT requires the complete assigned committee bitmap");
    }
    state = {
      committee,
      votes: new Map(),
      template: vote.token,
      resourceBase64: vote.resourceBase64,
      resourceSha256: vote.resourceSha256,
      submitted: false,
    };
    pending.set(vote.token.taskId, state);
  }
  if (state.submitted) return { complete: true };
  const expectedSigner = state.committee[vote.committeeIndex];
  if (!expectedSigner || expectedSigner.toLowerCase() !== vote.signerId.toLowerCase()) {
    throw new Error("signer is not at the claimed committee position");
  }
  if (!sameCertificate(state.template, vote.token)) {
    throw new Error("RVE shares disagree on the RDT statement");
  }
  if (
    state.resourceSha256.toLowerCase() !== vote.resourceSha256.toLowerCase()
      || state.resourceBase64 !== vote.resourceBase64
  ) {
    throw new Error("RVE shares disagree on reconstructed resource bytes");
  }
  const previous = state.votes.get(vote.committeeIndex);
  if (previous && previous.token.aggregatedSig.toLowerCase() !== vote.token.aggregatedSig.toLowerCase()) {
    throw new Error("equivocating RVE share");
  }
  state.votes.set(vote.committeeIndex, vote);
  if (state.votes.size !== state.committee.length) return { complete: false };

  const signatures = state.committee.map((_, index) => state!.votes.get(index)!.token.aggregatedSig);
  const aggregatedSig = await mcl.aggregate(signatures);
  const certificate: ResourceDeliveryToken = {
    ...state.template,
    signerIds: state.committee,
    aggregatedSig,
  };
  state.submitted = true;
  await client.submit(certificate);
  completed.set(certificate.taskId, {
    token: certificate,
    resourceBase64: state.resourceBase64,
    resourceSha256: state.resourceSha256,
  });
  log.info("aggregated RDT submitted", {
    taskId: certificate.taskId,
    signers: state.committee.length,
  });
  return { complete: true };
}

async function main(): Promise<void> {
  if (process.env.SECURE_EXPERIMENT !== "1") {
    throw new Error("RVE coordinator only runs with SECURE_EXPERIMENT=1");
  }
  const client = await ChainClient.fromEnvironment(
    (options: ChainClientOptions) => new CoordinatorChainClient(options),
    log,
  );
  await client.assertNetwork();
  const port = Number(process.env.RVE_COORDINATOR_PORT ?? "9300");
  createServer((request, response) => {
    (async () => {
      if (request.method === "GET" && request.url === "/health") {
        send(response, 200, { ok: true, pending: pending.size, completed: completed.size });
        return;
      }
      const packageMatch = request.url?.match(/^\/tasks\/(0x[0-9a-fA-F]{64})\/rdt$/);
      if (request.method === "GET" && packageMatch) {
        const deliveryPackage = completed.get(packageMatch[1] as Hex);
        if (!deliveryPackage) {
          send(response, 404, { error: "RDT package not ready" });
          return;
        }
        send(response, 200, deliveryPackage);
        return;
      }
      if (request.method !== "POST" || request.url !== "/vote") {
        send(response, 404, { error: "not found" });
        return;
      }
      const result = await acceptVote(client, await readJson<RveVote>(request));
      send(response, 202, result);
    })().catch((error) => {
      log.error("vote rejected", { error: String(error) });
      send(response, 400, { error: String(error) });
    });
  }).listen(port, "127.0.0.1", () => {
    log.info("listening on loopback; expose only through RA-TLS", { port });
  });
}

main().catch((error) => {
  log.error("coordinator failed", { error: String(error) });
  process.exitCode = 1;
});
