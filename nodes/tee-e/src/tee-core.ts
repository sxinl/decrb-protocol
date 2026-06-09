import { readFile } from "node:fs/promises";

import { Logger } from "@decrb/node-common";
import {
  MclBlsCli,
  domainHash,
  sha256Hex,
  solidityPotcDigest,
  solidityRdtDigest,
  type Hex,
  type ResourceDeliveryPackage,
  type ResourceDeliveryToken,
  type TaskGraph,
} from "@decrb/shared";

import { TEEEChainClient } from "./chain-client.ts";
import { EnclaveRuntime } from "./enclave-runtime.ts";

export interface TEECoreOptions {
  teeId: Hex;
  vseId: Hex;
  refsRoot: Hex;
  graphPath: string;
  rdtPath: string;
  rdtUrl?: string;
  signingKey: string;
  input: Uint8Array;
  chainClient: TEEEChainClient;
  runtime: EnclaveRuntime;
  cryptoBackend?: "research" | "mcl";
  blsSecretKey?: Hex;
  mcl?: MclBlsCli;
  submitChallengesOnChain?: boolean;
  logger?: Logger;
}

export class TEECore {
  private readonly options: TEECoreOptions;
  private readonly log: Logger;

  constructor(options: TEECoreOptions) {
    this.options = options;
    this.log = options.logger ?? new Logger("tee-core");
  }

  async executeAndCommit(taskId: Hex): Promise<void> {
    const graph = JSON.parse(await readFile(this.options.graphPath, "utf8")) as TaskGraph;
    const deliveryPackage = await this.loadDeliveryPackage(taskId);
    const token = deliveryPackage.token;
    if (token.taskId.toLowerCase() !== taskId.toLowerCase()) {
      throw new Error("RDT taskId does not match ResourceCertified event");
    }
    if (token.teeId.toLowerCase() !== this.options.teeId.toLowerCase()) {
      throw new Error("RDT teeId does not match this executor");
    }
    if (token.refsRoot.toLowerCase() !== this.options.refsRoot.toLowerCase()) {
      throw new Error("RDT refsRoot does not match the configured resource");
    }
    const deliveredResource = deliveryPackage.resourceBase64
      ? new Uint8Array(Buffer.from(deliveryPackage.resourceBase64, "base64"))
      : this.options.input;
    if (
      deliveryPackage.resourceSha256
        && sha256Hex(deliveredResource).toLowerCase() !== deliveryPackage.resourceSha256.toLowerCase()
    ) {
      throw new Error("Delivered resource hash does not match the RVE package");
    }
    const result = this.options.runtime.execute({
      taskId,
      teeId: this.options.teeId,
      vseId: this.options.vseId,
      leaseId: domainHash("execution-lease", taskId, this.options.teeId),
      graph,
      refsRoot: this.options.refsRoot,
      resourceToken: token,
      input: deliveredResource,
      epoch: 0n,
      signingKey: this.options.signingKey,
    });
    if (this.options.cryptoBackend === "mcl") {
      if (!this.options.blsSecretKey) throw new Error("BLS_SECRET_KEY is required for secure TEE mode");
      const rdtDigest = solidityRdtDigest(token);
      const digest = solidityPotcDigest({
        taskId,
        teeId: this.options.teeId,
        vseId: this.options.vseId,
        rdtDigest,
        hReceipt: result.commitment.hReceipt,
        tl1Root: result.commitment.tl1Root,
        tl2Root: result.commitment.tl2Root,
        outCommit: result.commitment.outCommit,
        traceLength: result.commitment.traceLength,
      });
      const signed = await (this.options.mcl ?? new MclBlsCli()).sign(this.options.blsSecretKey, digest);
      result.commitment.potc = signed.signature;
      result.commitment.negativeMessagePoint = signed.negativeMessagePoint;
    }
    await this.options.chainClient.submitTraceCommitment(result.commitment);
    this.log.info("trace committed", {
      taskId,
      tl1Root: result.commitment.tl1Root,
      tl2Root: result.commitment.tl2Root,
      outCommit: result.commitment.outCommit,
    });
  }

  async answerChallenge(
    taskId: Hex,
    l1Indices: number[],
    l2Indices: number[],
    criticalIndices: number[],
  ): Promise<void> {
    const unique = [...new Set([...l1Indices, ...criticalIndices])];
    for (const eventIndex of unique) {
      const opening = this.options.runtime.opening(taskId, eventIndex);
      if (this.options.submitChallengesOnChain) {
        await this.options.chainClient.submitOpening(taskId, opening);
      }
      if (criticalIndices.includes(eventIndex)) {
        const localProof = this.options.runtime.localProof(taskId, eventIndex, this.options.signingKey);
        if (this.options.submitChallengesOnChain) {
          await this.options.chainClient.submitLocalProof(
            taskId,
            eventIndex,
            localProof.statementHash,
            localProof.proof,
          );
        }
      }
    }
    for (const groupIndex of [...new Set(l2Indices)]) {
      const opening = this.options.runtime.groupOpening(taskId, groupIndex);
      if (this.options.submitChallengesOnChain) {
        await this.options.chainClient.submitGroupOpening(taskId, opening);
      }
    }
    this.log.info("challenge answered", { taskId, openings: unique.length, groups: l2Indices.length });
  }

  private async loadDeliveryPackage(taskId: Hex): Promise<ResourceDeliveryPackage> {
    let parsed: ResourceDeliveryPackage | ResourceDeliveryToken;
    if (this.options.rdtUrl) {
      const response = await fetch(new URL(`/tasks/${taskId}/rdt`, this.options.rdtUrl));
      if (!response.ok) throw new Error(`RDT delivery service returned ${response.status}`);
      parsed = await response.json() as ResourceDeliveryPackage;
    } else {
      parsed = JSON.parse(await readFile(this.options.rdtPath, "utf8")) as ResourceDeliveryPackage | ResourceDeliveryToken;
    }
    if ("token" in parsed) return parsed;
    return {
      token: parsed,
      resourceBase64: "",
      resourceSha256: sha256Hex(this.options.input),
    };
  }
}
