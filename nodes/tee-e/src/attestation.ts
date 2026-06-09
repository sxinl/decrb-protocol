import { domainHash, type Hex } from "@decrb/shared";

export interface EnclaveQuote {
  mrenclave: Hex;
  vseId: Hex;
  publicKey: Hex;
  taskId: Hex;
  leaseId: Hex;
  reportData: Hex;
}

export class TEEAttestationService {
  createQuote(input: Omit<EnclaveQuote, "reportData">): EnclaveQuote {
    return {
      ...input,
      reportData: domainHash(
        "tee-e-quote",
        input.mrenclave,
        input.vseId,
        input.publicKey,
        input.taskId,
        input.leaseId,
      ),
    };
  }

  verifyQuote(quote: EnclaveQuote): boolean {
    return this.createQuote(quote).reportData.toLowerCase() === quote.reportData.toLowerCase();
  }
}
