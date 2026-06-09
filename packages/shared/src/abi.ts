export const registryAbi = [
  "function registerTEE(bytes32 teeId,bytes32 mrenclave,bytes32 pkAtt,bytes32 vseId,bytes32 operatorId) payable",
  "function registerTEESecure(bytes32 teeId,bytes32 mrenclave,bytes32 vseId,bytes32 operatorId,bytes blsPublicKey,bytes proofOfPossession,bytes negativePopMessagePoint,bytes32 attestationReportData,bytes32 attestationEvidenceId) payable",
  "function registerVSE(bytes32 vseId,bytes32 mrenclaveVSE,bytes32[] opSet,bytes32 semanticsHash,bytes32 quantSpec,address verifierContract)",
  "function registerRVE(bytes32 rveId,bytes pkBls,bytes pop,bytes32 operatorId,bytes32 capability) payable",
  "function registerRVESecure(bytes32 rveId,bytes pkBls,bytes proofOfPossession,bytes negativePopMessagePoint,bytes32 operatorId,bytes32 capability,bytes32 attestationReportData,bytes32 attestationEvidenceId) payable",
  "function registerAuditor(bytes32 auditorId,bytes32 operatorId,bytes publicKey) payable",
  "function registerAuditorSecure(bytes32 auditorId,bytes32 operatorId,bytes publicKey,bytes proofOfPossession,bytes negativePopMessagePoint) payable",
  "function registerResource(string sid,string version,bytes32 refsRoot,bytes32 bundleRoot,string uri) returns (bytes32)",
  "function activate(uint8 entityKind,bytes32 entityId)",
  "function isActiveTEE(bytes32 teeId) view returns (bool)",
  "function isActiveRVE(bytes32 rveId) view returns (bool)",
  "function isActiveAuditor(bytes32 auditorId) view returns (bool)",
  "event EntityRegistered(uint8 indexed entityKind,bytes32 indexed entityId,address indexed account)",
] as const;

export const taskAbi = [
  "function submitTask(bytes32 vseId,bytes32 graphRoot,bytes32 refsRoot,bytes32 inputPolicyHash,bytes32 outputPolicyHash,(uint16 qL1,uint16 qL2,uint16 qCritical,uint16 minAuditVotes),(uint8 level,uint16 minRveSigners,uint16 minAuditors,bytes32 policyHash),uint256 deadline) payable returns (bytes32)",
  "function assignExecutor(bytes32 taskId,bytes32 seed)",
  "function certifyResource(bytes32 taskId,(bytes32 taskId,bytes32 teeId,bytes32 refsRoot,bytes32 hBundle,string codec,uint16 n,uint16 k,bytes aggregatedSig,bytes signerBitmap,bytes negativeMessagePoint))",
  "function commitTrace(bytes32 taskId,bytes32 hReceipt,bytes potc,bytes negativeMessagePoint,bytes32 tl1Root,bytes32 tl2Root,bytes32 outCommit,uint32 traceLength,uint32 groupCount)",
  "function generateChallenge(bytes32 taskId,bytes32 beaconValue)",
  "function finalizeResult(bytes32 taskId,string encryptedResultUri)",
  "function getTaskStatus(bytes32 taskId) view returns (uint8)",
  "function getAssignedEntities(bytes32 taskId) view returns (bytes32 teeId,bytes32[] rves)",
  "function getTraceRoots(bytes32 taskId) view returns (bytes32 tl1Root,bytes32 tl2Root,uint32 traceLength,uint32 groupCount)",
  "function getChallenges(bytes32 taskId) view returns (uint32[] cL1,uint32[] cL2,uint32[] cCritical)",
  "function proofLevelOf(bytes32 taskId) view returns (uint8)",
  "event TaskSubmitted(bytes32 indexed taskId,address indexed requester,bytes32 indexed vseId)",
  "event TaskAssigned(bytes32 indexed taskId,bytes32 indexed teeId,bytes32[] rveCommittee)",
  "event ResourceCertified(bytes32 indexed taskId,bytes32 indexed teeId,bytes32 rdtDigest)",
  "event TraceCommitted(bytes32 indexed taskId,bytes32 hReceipt,bytes32 tl1Root,bytes32 tl2Root,bytes32 outCommit)",
  "event TaskChallenged(bytes32 indexed taskId,bytes32 seed,uint32[] cL1,uint32[] cL2,uint32[] cCritical)",
  "event TaskAccepted(bytes32 indexed taskId,uint8 securityLevel)",
  "event TaskRejected(bytes32 indexed taskId,bytes32 reason)",
  "event TaskCompleted(bytes32 indexed taskId,string resultUri)",
] as const;

export const auditAbi = [
  "function submitOpening(bytes32 taskId,uint32 eventIndex,bytes32 eventHash,bytes32[] proof,bool[] siblingOnLeft,bytes evidence)",
  "function submitGroupOpening(bytes32 taskId,uint32 groupIndex,bytes32 groupRoot,bytes32[] proof,bool[] siblingOnLeft)",
  "function submitLocalProof(bytes32 taskId,uint32 eventIndex,bytes32 statementHash,bytes proof)",
  "function submitAuditVote(bytes32 taskId,bool accept,bytes32 evidenceHash)",
  "function aggregateVotes(bytes32 taskId,bytes poseCertificate)",
  "event AuditVoteSubmitted(bytes32 indexed taskId,bytes32 indexed auditorId,bool accept,bytes32 evidenceHash)",
  "event AuditCompleted(bytes32 indexed taskId,bool accepted,uint8 securityLevel)",
] as const;

export const paymentAbi = [
  "function dispute(bytes32 taskId,bytes evidence)",
  "function balanceOfTask(bytes32 taskId) view returns (uint256)",
  "event PaymentReleased(bytes32 indexed taskId,uint256 totalAmount)",
  "event DisputeStarted(bytes32 indexed taskId,address indexed claimant,bytes32 evidenceHash)",
] as const;
