import { hashObject, type Checkpoint, type ExecutionResult, type Hex } from "@decrb/shared";

export class RecoveryManager {
  checkpoint(
    taskId: Hex,
    result: ExecutionResult,
    mrenclave: Hex,
    vseId: Hex,
  ): Checkpoint {
    return {
      taskId,
      lastSequence: result.events.length,
      checkpointRoot: hashObject(result.events),
      traceWitnessHash: hashObject(result.eventHashes),
      tl1Root: result.commitment.tl1Root,
      tl2Root: result.commitment.tl2Root,
      outCommit: result.commitment.outCommit,
      mrenclave,
      vseId,
    };
  }

  canRestore(checkpoint: Checkpoint, mrenclaveNew: Hex, compatibleVseIds: readonly Hex[]): boolean {
    return checkpoint.mrenclave.toLowerCase() === mrenclaveNew.toLowerCase()
      || compatibleVseIds.some((id) => id.toLowerCase() === checkpoint.vseId.toLowerCase());
  }

  assertCommitmentsUnchanged(checkpoint: Checkpoint, result: ExecutionResult): void {
    if (
      checkpoint.tl1Root !== result.commitment.tl1Root
      || checkpoint.tl2Root !== result.commitment.tl2Root
      || checkpoint.outCommit !== result.commitment.outCommit
    ) {
      throw new Error("Recovered execution changed immutable commitments");
    }
  }
}
