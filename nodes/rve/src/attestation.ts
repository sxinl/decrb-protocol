import { domainHash, type Hex } from "@decrb/shared";

export interface AttestationQuote {
  enclaveKind: "RVE";
  enclaveId: Hex;
  mrenclave: Hex;
  publicKey: Hex;
  taskId: Hex;
  leaseId: Hex;
  quoteHash: Hex;
}

export class AttestationService {
  createQuote(enclaveId: Hex, taskId: Hex, leaseId: Hex, publicKey: Hex, mrenclave: Hex): AttestationQuote {
    return {
      enclaveKind: "RVE",
      enclaveId,
      mrenclave,
      publicKey,
      taskId,
      leaseId,
      quoteHash: domainHash("rve-attestation", enclaveId, taskId, leaseId, publicKey, mrenclave),
    };
  }
}
