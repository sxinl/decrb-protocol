import { Logger } from "@decrb/node-common";
import {
  domainHash,
  verifyMerkleProof,
  type AuditVote,
  type GroupOpening,
  type Hex,
  type TraceOpening,
} from "@decrb/shared";

import { AuditChainClient } from "./chain-client.ts";
import { ProofVerifier } from "./proof-verifier.ts";
import { TraceVerifier } from "./trace-verifier.ts";
import { VoteAggregator } from "./vote-aggregator.ts";

export interface AuditEngineOptions {
  chainClient: AuditChainClient;
  traceVerifier: TraceVerifier;
  proofVerifier: ProofVerifier;
  voteAggregator: VoteAggregator;
  teeOpeningUrl: string;
  localProofKey: string;
  autoAggregate?: boolean;
  logger?: Logger;
}

export class AuditEngine {
  private readonly options: AuditEngineOptions;
  private readonly log: Logger;
  private readonly localVotes: AuditVote[] = [];

  constructor(options: AuditEngineOptions) {
    this.options = options;
    this.log = options.logger ?? new Logger("audit-engine");
  }

  async audit(taskId: Hex, cL1: number[], cL2: number[], cCritical: number[]): Promise<void> {
    const roots = await this.options.chainClient.traceRoots(taskId);
    let accept = true;
    const evidence: Hex[] = [];
    for (const eventIndex of [...new Set([...cL1, ...cCritical])]) {
      const opening = await this.fetchOpening(taskId, eventIndex);
      const validTrace = this.options.traceVerifier.verifyOpening(opening, roots.tl1Root);
      await this.options.chainClient.submitOpening(taskId, opening);
      if (!validTrace) accept = false;
      evidence.push(domainHash("opening-evidence", opening.eventHash, validTrace ? "ok" : "bad"));
      if (cCritical.includes(eventIndex)) {
        const local = await this.fetchLocalProof(taskId, eventIndex);
        if (
          !this.options.proofVerifier.verifyLocalProof(
            taskId,
            opening,
            local.statementHash,
            local.proof,
            this.options.localProofKey,
          )
        ) {
          accept = false;
        } else {
          await this.options.chainClient.submitLocalProof(taskId, eventIndex, local.statementHash, local.proof);
        }
      }
    }
    for (const groupIndex of [...new Set(cL2)]) {
      const opening = await this.fetchGroupOpening(taskId, groupIndex);
      const validGroup = verifyMerkleProof(opening.groupRoot, opening.merkleProof, roots.tl2Root);
      if (!validGroup) accept = false;
      await this.options.chainClient.submitGroupOpening(taskId, opening);
      evidence.push(domainHash("group-evidence", opening.groupRoot, validGroup ? "ok" : "bad"));
    }
    const vote = this.options.voteAggregator.createVote(taskId, accept, domainHash("audit-evidence", ...evidence));
    this.localVotes.push(vote);
    await this.options.chainClient.submitVote(vote);
    if (this.options.autoAggregate) {
      await this.options.chainClient.aggregate(taskId, this.options.voteAggregator.poseCertificate(taskId, this.localVotes));
    }
    this.log.info("audit vote submitted", { taskId, accept });
  }

  private async fetchOpening(taskId: Hex, eventIndex: number): Promise<TraceOpening> {
    const response = await fetch(new URL(`/tasks/${taskId}/openings/${eventIndex}`, this.options.teeOpeningUrl));
    if (!response.ok) throw new Error(`TEE-E opening service returned ${response.status}`);
    return response.json() as Promise<TraceOpening>;
  }

  private async fetchLocalProof(taskId: Hex, eventIndex: number): Promise<{ statementHash: Hex; proof: Hex }> {
    const response = await fetch(new URL(`/tasks/${taskId}/local-proofs/${eventIndex}`, this.options.teeOpeningUrl));
    if (!response.ok) throw new Error(`TEE-E local proof service returned ${response.status}`);
    return response.json() as Promise<{ statementHash: Hex; proof: Hex }>;
  }

  private async fetchGroupOpening(taskId: Hex, groupIndex: number): Promise<GroupOpening> {
    const response = await fetch(new URL(`/tasks/${taskId}/groups/${groupIndex}`, this.options.teeOpeningUrl));
    if (!response.ok) throw new Error(`TEE-E group opening service returned ${response.status}`);
    return response.json() as Promise<GroupOpening>;
  }
}
