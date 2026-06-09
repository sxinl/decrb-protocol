import {
  domainHash,
  hashObject,
  type Hex,
  ProofLevel,
  type SecurityProfile,
  type TaskGraph,
  type TaskManifest,
} from "@decrb/shared";
import { parseEther } from "ethers";

export interface TaskBuilderInput {
  vseId: Hex;
  graph: TaskGraph;
  refsRoot: Hex;
  level?: ProofLevel;
  profile?: SecurityProfile;
  minRveSigners?: number;
  minAuditors?: number;
  durationSeconds?: number;
  depositEth?: string;
}

export class TaskBuilder {
  build(input: TaskBuilderInput): TaskManifest {
    const level = input.level ?? (
      input.profile === "basic"
        ? ProofLevel.Decrb
        : input.profile === "enhanced"
          ? ProofLevel.PoseEnhanced
          : ProofLevel.PoseLite
    );
    const minAuditors = level === ProofLevel.Decrb ? 0 : (input.minAuditors ?? 1);
    const minRveSigners = input.minRveSigners ?? 1;
    return {
      epoch: 0n,
      vseId: input.vseId,
      graphRoot: hashObject(input.graph),
      refsRoot: input.refsRoot,
      inputPolicyHash: domainHash("input-policy", "default"),
      outputPolicyHash: domainHash("output-policy", "encrypted-cid"),
      auditPolicy: {
        qL1: level === ProofLevel.Decrb ? 0 : 2,
        qL2: level === ProofLevel.PoseEnhanced ? 1 : 0,
        qCritical: level === ProofLevel.PoseEnhanced ? 1 : 0,
        minAuditVotes: minAuditors,
      },
      proofPolicy: {
        level,
        minRveSigners,
        minAuditors,
        policyHash: domainHash("proof-policy", String(level)),
      },
      deadline: BigInt(Math.floor(Date.now() / 1000) + (input.durationSeconds ?? 3600)),
      deposit: parseEther(input.depositEth ?? "0.05"),
    };
  }
}
