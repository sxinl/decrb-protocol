import { domainHash, sha256Hex, type Hex } from "@decrb/shared";

export interface ResultEnvelope {
  taskId: Hex;
  resultUri: string;
  ciphertext: Uint8Array;
  outCommit: Hex;
}

export class ResultReceiver {
  verifyEnvelope(envelope: ResultEnvelope): boolean {
    const expected = domainHash("output", sha256Hex(envelope.ciphertext), envelope.taskId, envelope.resultUri);
    return expected.toLowerCase() === envelope.outCommit.toLowerCase();
  }
}
