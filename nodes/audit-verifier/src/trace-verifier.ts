import {
  hashExecutionEvent,
  verifyMerkleProof,
  type Hex,
  type TraceOpening,
} from "@decrb/shared";

export class TraceVerifier {
  verifyOpening(opening: TraceOpening, tl1Root: Hex): boolean {
    const eventHash = hashExecutionEvent(opening.event);
    return eventHash.toLowerCase() === opening.eventHash.toLowerCase()
      && verifyMerkleProof(opening.eventHash, opening.merkleProof, tl1Root)
      && opening.event.previousState !== opening.event.nextState
      && opening.resourceOpen.toLowerCase() === opening.event.resourceToken.toLowerCase();
  }
}
