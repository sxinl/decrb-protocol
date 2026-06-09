#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { loadContractAddresses, registryAbi, type Hex } from "../packages/shared/src/index.ts";
import { Contract, JsonRpcProvider, NonceManager, Wallet, parseEther } from "ethers";

const attestationAbi = [
  "function evidenceDigest((bytes32 entityId,bytes32 quoteHash,bytes32 reportData,bytes32 mrenclave,bytes32 mrsigner,uint16 isvProdId,uint16 isvSvn,uint8 qvResult,uint64 verifiedAt,uint64 validUntil,bool revoked)) pure returns (bytes32)",
  "function submit((bytes32 entityId,bytes32 quoteHash,bytes32 reportData,bytes32 mrenclave,bytes32 mrsigner,uint16 isvProdId,uint16 isvSvn,uint8 qvResult,uint64 verifiedAt,uint64 validUntil,bool revoked),bytes[] signatures) returns (bytes32)",
] as const;

interface Registration {
  kind: "tee" | "rve" | "auditor";
  entityId: Hex;
  operatorId: Hex;
  stakeEth?: string;
  evidence?: {
    quoteHash: Hex;
    reportData: Hex;
    mrenclave: Hex;
    mrsigner: Hex;
    isvProdId: number;
    isvSvn: number;
    qvResult: 1;
    verifiedAt: number;
    validUntil: number;
    signatures: Hex[];
  };
  tee?: {
    vseId: Hex;
    blsPublicKey: Hex;
    proofOfPossession: Hex;
    negativePopMessagePoint: Hex;
  };
  rve?: {
    capability: Hex;
    blsPublicKey: Hex;
    proofOfPossession: Hex;
    negativePopMessagePoint: Hex;
  };
  auditor?: {
    publicKey: Hex;
    proofOfPossession: Hex;
    negativePopMessagePoint: Hex;
  };
}

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) throw new Error("Usage: npm run secure:register -- <registration.json>");
  const registration = JSON.parse(await readFile(path, "utf8")) as Registration;
  const addresses = await loadContractAddresses(
    process.env.CONTRACT_ADDRESSES_PATH ?? "config/contract-addresses.json",
  );
  if (!addresses.secureMode || !addresses.attestation) {
    throw new Error("Secure contracts with AttestationRegistry are required");
  }
  const keyPath = process.env.PRIVATE_KEY_FILE;
  if (!keyPath) throw new Error("PRIVATE_KEY_FILE is required");
  const privateKey = (await readFile(keyPath, "utf8")).trim();
  const provider = new JsonRpcProvider(process.env.RPC_URL ?? "http://127.0.0.1:8545", addresses.chainId);
  const signer = new NonceManager(new Wallet(privateKey, provider));
  const registry = new Contract(addresses.registry, registryAbi, signer);
  const stake = { value: parseEther(registration.stakeEth ?? "0.02") };

  let evidenceId: Hex = `0x${"00".repeat(32)}`;
  if (registration.kind !== "auditor") {
    if (!registration.evidence) throw new Error(`${registration.kind} registration requires DCAP evidence`);
    const evidence = [
      registration.entityId,
      registration.evidence.quoteHash,
      registration.evidence.reportData,
      registration.evidence.mrenclave,
      registration.evidence.mrsigner,
      registration.evidence.isvProdId,
      registration.evidence.isvSvn,
      registration.evidence.qvResult,
      registration.evidence.verifiedAt,
      registration.evidence.validUntil,
      false,
    ] as const;
    const attestation = new Contract(addresses.attestation, attestationAbi, signer);
    evidenceId = await attestation.evidenceDigest(evidence) as Hex;
    await (await attestation.submit(evidence, registration.evidence.signatures)).wait();
  }

  if (registration.kind === "tee") {
    if (!registration.tee || !registration.evidence) throw new Error("Missing tee registration fields");
    await (await registry.registerTEESecure(
      registration.entityId,
      registration.evidence.mrenclave,
      registration.tee.vseId,
      registration.operatorId,
      registration.tee.blsPublicKey,
      registration.tee.proofOfPossession,
      registration.tee.negativePopMessagePoint,
      registration.evidence.reportData,
      evidenceId,
      stake,
    )).wait();
  } else if (registration.kind === "rve") {
    if (!registration.rve || !registration.evidence) throw new Error("Missing rve registration fields");
    await (await registry.registerRVESecure(
      registration.entityId,
      registration.rve.blsPublicKey,
      registration.rve.proofOfPossession,
      registration.rve.negativePopMessagePoint,
      registration.operatorId,
      registration.rve.capability,
      registration.evidence.reportData,
      evidenceId,
      stake,
    )).wait();
  } else {
    if (!registration.auditor) throw new Error("Missing auditor registration fields");
    await (await registry.registerAuditorSecure(
      registration.entityId,
      registration.operatorId,
      registration.auditor.publicKey,
      registration.auditor.proofOfPossession,
      registration.auditor.negativePopMessagePoint,
      stake,
    )).wait();
  }
  console.log(JSON.stringify({ kind: registration.kind, entityId: registration.entityId, evidenceId }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
