import {
  DeterministicVse,
  domainHash,
  hashObject,
  hexToBytes,
  researchSign,
  type ExecutionResult,
  type GroupOpening,
  type Hex,
  type ResourceDeliveryToken,
  type TaskGraph,
  type TraceOpening,
} from "@decrb/shared";

export interface ExecuteTaskInput {
  taskId: Hex;
  teeId: Hex;
  vseId: Hex;
  leaseId: Hex;
  graph: TaskGraph;
  refsRoot: Hex;
  resourceToken: ResourceDeliveryToken;
  input: Uint8Array;
  epoch: bigint;
  signingKey: string;
}

export class EnclaveRuntime {
  private readonly vse = new DeterministicVse();
  private readonly results = new Map<Hex, ExecutionResult>();

  execute(input: ExecuteTaskInput): ExecutionResult {
    const graphRoot = hashObject(input.graph);
    const result = this.vse.execute(
      input.graph,
      new Map([["input", input.input]]),
      {
        taskId: input.taskId,
        teeId: input.teeId,
        vseId: input.vseId,
        leaseId: input.leaseId,
        graphRoot,
        refsRoot: input.refsRoot,
        inputCommit: domainHash("input", input.input),
        resourceToken: input.resourceToken,
        epoch: input.epoch,
        signingKey: input.signingKey,
      },
    );
    this.results.set(input.taskId, result);
    return result;
  }

  opening(taskId: Hex, eventIndex: number): TraceOpening {
    const result = this.results.get(taskId);
    if (!result) throw new Error(`No trace retained for task ${taskId}`);
    return this.vse.opening(result, eventIndex);
  }

  groupOpening(taskId: Hex, groupIndex: number): GroupOpening {
    const result = this.results.get(taskId);
    if (!result) throw new Error(`No trace retained for task ${taskId}`);
    return this.vse.groupOpening(result, groupIndex);
  }

  localProof(taskId: Hex, eventIndex: number, signingKey: string): { statementHash: Hex; proof: Hex } {
    const opening = this.opening(taskId, eventIndex);
    const statementHash = domainHash(
      "local-proof-statement",
      taskId,
      opening.event.op,
      opening.event.inputRoot,
      opening.event.outputRoot,
      opening.event.previousState,
      opening.event.nextState,
    );
    return {
      statementHash,
      proof: researchSign("local-proof", signingKey, statementHash),
    };
  }

  restoreInput(inputHex: Hex): Uint8Array {
    return hexToBytes(inputHex);
  }
}
