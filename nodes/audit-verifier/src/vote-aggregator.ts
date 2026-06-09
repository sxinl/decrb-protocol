import { domainHash, researchSign, type AuditVote, type Hex } from "@decrb/shared";

export class VoteAggregator {
  private readonly auditorId: Hex;
  private readonly signingKey: string;

  constructor(
    auditorId: Hex,
    signingKey: string,
  ) {
    this.auditorId = auditorId;
    this.signingKey = signingKey;
  }

  createVote(taskId: Hex, accept: boolean, evidenceHash: Hex): AuditVote {
    const digest = domainHash("audit-vote", taskId, accept ? "accept" : "reject", evidenceHash);
    return {
      taskId,
      auditorId: this.auditorId,
      accept,
      evidenceHash,
      signature: researchSign("audit-vote", this.signingKey, digest),
    };
  }

  poseCertificate(taskId: Hex, votes: AuditVote[]): Hex {
    return domainHash("pose-certificate", taskId, ...votes.map((vote) => vote.signature).sort());
  }
}
