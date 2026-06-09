import { ChainClient, type ChainClientOptions } from "@decrb/node-common";
import type { AuditVote, GroupOpening, Hex, TraceOpening } from "@decrb/shared";
import { hexlify, toUtf8Bytes } from "ethers";

export class AuditChainClient extends ChainClient {
  listenChallenge(
    callback: (taskId: Hex, cL1: number[], cL2: number[], cCritical: number[]) => Promise<void>,
  ): void {
    this.listen(this.task, "TaskChallenged", async (taskId, _seed, cL1, cL2, cCritical) => {
      await callback(
        taskId as Hex,
        (cL1 as bigint[]).map(Number),
        (cL2 as bigint[]).map(Number),
        (cCritical as bigint[]).map(Number),
      );
    });
  }

  async traceRoots(taskId: Hex): Promise<{ tl1Root: Hex; tl2Root: Hex; traceLength: number; groupCount: number }> {
    const [tl1Root, tl2Root, traceLength, groupCount] = await this.task.getTraceRoots(taskId);
    return {
      tl1Root: tl1Root as Hex,
      tl2Root: tl2Root as Hex,
      traceLength: Number(traceLength),
      groupCount: Number(groupCount),
    };
  }

  async submitOpening(taskId: Hex, opening: TraceOpening): Promise<void> {
    await this.sendPrepared(
      this.audit.submitOpening(
        taskId,
        opening.event.index,
        opening.eventHash,
        opening.merkleProof.map((step) => step.sibling),
        opening.merkleProof.map((step) => step.siblingOnLeft),
        hexlify(toUtf8Bytes(JSON.stringify(opening))),
      ),
    );
  }

  async submitGroupOpening(taskId: Hex, opening: GroupOpening): Promise<void> {
    await this.sendPrepared(
      this.audit.submitGroupOpening(
        taskId,
        opening.groupIndex,
        opening.groupRoot,
        opening.merkleProof.map((step) => step.sibling),
        opening.merkleProof.map((step) => step.siblingOnLeft),
      ),
    );
  }

  async submitLocalProof(taskId: Hex, eventIndex: number, statementHash: Hex, proof: Hex): Promise<void> {
    await this.sendPrepared(this.audit.submitLocalProof(taskId, eventIndex, statementHash, proof));
  }

  async submitVote(vote: AuditVote): Promise<void> {
    await this.sendPrepared(this.audit.submitAuditVote(vote.taskId, vote.accept, vote.evidenceHash));
  }

  async aggregate(taskId: Hex, poseCertificate: Hex): Promise<void> {
    await this.sendPrepared(this.audit.aggregateVotes(taskId, poseCertificate));
  }
}
