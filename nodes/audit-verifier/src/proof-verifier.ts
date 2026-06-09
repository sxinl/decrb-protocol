import { domainHash, researchVerify, type Hex, type TraceOpening } from "@decrb/shared";

export class ProofVerifier {
  verifyLocalProof(
    taskId: Hex,
    opening: TraceOpening,
    statementHash: Hex,
    proof: Hex,
    key: string,
  ): boolean {
    const expectedStatementHash = this.statementHash(taskId, opening);
    return statementHash.toLowerCase() === expectedStatementHash.toLowerCase()
      && researchVerify("local-proof", key, expectedStatementHash, proof);
  }

  statementHash(taskId: Hex, opening: TraceOpening): Hex {
    return domainHash(
      "local-proof-statement",
      taskId,
      opening.event.op,
      opening.event.inputRoot,
      opening.event.outputRoot,
      opening.event.previousState,
      opening.event.nextState,
    );
  }
}
