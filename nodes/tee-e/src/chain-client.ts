import { ChainClient, type ChainClientOptions } from "@decrb/node-common";
import type { GroupOpening, Hex, TraceCommitment, TraceOpening } from "@decrb/shared";
import { hexlify, toUtf8Bytes } from "ethers";

export class TEEEChainClient extends ChainClient {
  readonly teeId: Hex;

  constructor(options: ChainClientOptions, teeId: Hex) {
    super(options);
    this.teeId = teeId;
  }

  listenResourceCertified(callback: (taskId: Hex) => Promise<void>): void {
    this.listen(this.task, "ResourceCertified", async (taskId, teeId) => {
      if (String(teeId).toLowerCase() === this.teeId.toLowerCase()) {
        await callback(taskId as Hex);
      }
    });
  }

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

  async submitTraceCommitment(commitment: TraceCommitment): Promise<void> {
    await this.sendPrepared(
      this.task.commitTrace(
        commitment.taskId,
        commitment.hReceipt,
        commitment.potc,
        commitment.negativeMessagePoint,
        commitment.tl1Root,
        commitment.tl2Root,
        commitment.outCommit,
        commitment.traceLength,
        commitment.groupCount,
      ),
    );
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
}
