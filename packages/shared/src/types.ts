export type Hex = `0x${string}`;

export const ProofLevel = {
  Decrb: 0,
  PoseLite: 1,
  PoseEnhanced: 2,
} as const;

export type ProofLevel = (typeof ProofLevel)[keyof typeof ProofLevel];

export interface AuditPolicy {
  qL1: number;
  qL2: number;
  qCritical: number;
  minAuditVotes: number;
}

export interface ProofPolicy {
  level: ProofLevel;
  minRveSigners: number;
  minAuditors: number;
  policyHash: Hex;
}

export interface TaskManifest {
  taskId?: Hex;
  epoch: bigint;
  requester?: Hex;
  vseId: Hex;
  graphRoot: Hex;
  refsRoot: Hex;
  inputPolicyHash: Hex;
  outputPolicyHash: Hex;
  auditPolicy: AuditPolicy;
  proofPolicy: ProofPolicy;
  deadline: bigint;
  deposit: bigint;
}

export interface ResourceDescriptor {
  sid: string;
  version: string;
  refsRoot: Hex;
  byteLength: number;
  codec: "rs-gf256";
  n: number;
  k: number;
  shardRoots: Hex[];
  bundleRoot: Hex;
}

export interface ResourceDeliveryToken {
  taskId: Hex;
  teeId: Hex;
  refsRoot: Hex;
  hBundle: Hex;
  codec: "rs-gf256";
  n: number;
  k: number;
  signerIds: Hex[];
  signerBitmap: Hex;
  aggregatedSig: Hex;
  negativeMessagePoint: Hex;
}

export interface ResourceDeliveryPackage {
  token: ResourceDeliveryToken;
  resourceBase64: string;
  resourceSha256: Hex;
}

export interface TaskGraphNode {
  id: string;
  op: "Identity" | "Hash" | "Concat" | "Xor" | "LinearInt8" | "ReLUInt8";
  inputs: string[];
  parameters?: Record<string, unknown>;
  critical?: boolean;
}

export interface TaskGraph {
  version: 1;
  nodes: TaskGraphNode[];
  outputs: string[];
}

export interface ExecutionEvent {
  index: number;
  nodeId: string;
  op: TaskGraphNode["op"];
  depHash: Hex;
  inputRoot: Hex;
  outputRoot: Hex;
  previousState: Hex;
  nextState: Hex;
  resourceToken: Hex;
  criticality: 0 | 1;
}

export interface MerkleProofStep {
  sibling: Hex;
  siblingOnLeft: boolean;
}

export interface TraceOpening {
  event: ExecutionEvent;
  eventHash: Hex;
  merkleProof: MerkleProofStep[];
  resourceOpen: Hex;
  stateOpen: Hex;
  dependencyOpen: Hex;
}

export interface GroupOpening {
  groupIndex: number;
  groupRoot: Hex;
  merkleProof: MerkleProofStep[];
}

export interface TraceCommitment {
  taskId: Hex;
  teeId: Hex;
  vseId: Hex;
  leaseId: Hex;
  tl1Root: Hex;
  tl2Root: Hex;
  outCommit: Hex;
  hReceipt: Hex;
  potc: Hex;
  negativeMessagePoint: Hex;
  traceLength: number;
  groupCount: number;
}

export interface AuditVote {
  taskId: Hex;
  auditorId: Hex;
  accept: boolean;
  evidenceHash: Hex;
  signature: Hex;
}

export interface Checkpoint {
  taskId: Hex;
  lastSequence: number;
  checkpointRoot: Hex;
  traceWitnessHash: Hex;
  tl1Root: Hex;
  tl2Root: Hex;
  outCommit: Hex;
  mrenclave: Hex;
  vseId: Hex;
}
