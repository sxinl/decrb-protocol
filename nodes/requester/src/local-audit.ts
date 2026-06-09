import { hashExecutionEvent, verifyMerkleProof, type Hex, type TraceOpening } from "@decrb/shared";

export class LocalAuditor {
  verifyOpening(opening: TraceOpening, tl1Root: Hex): boolean {
    return hashExecutionEvent(opening.event).toLowerCase() === opening.eventHash.toLowerCase()
      && verifyMerkleProof(opening.eventHash, opening.merkleProof, tl1Root);
  }
}
