import {
  bitmapFromIndices,
  countBitmapBits,
  domainHash,
  researchSign,
  researchVerify,
} from "./crypto.ts";
import type { Hex, ResourceDeliveryToken } from "./types.ts";

export interface RdtInput {
  taskId: Hex;
  teeId: Hex;
  refsRoot: Hex;
  hBundle: Hex;
  n: number;
  k: number;
}

export function rdtDigest(input: RdtInput): Hex {
  return domainHash(
    "rdt",
    input.taskId,
    input.teeId,
    input.refsRoot,
    input.hBundle,
    String(input.n),
    String(input.k),
  );
}

export function createResearchRdt(
  input: RdtInput,
  committee: Array<{ id: Hex; key: string; registryIndex: number }>,
  registrySize: number,
): ResourceDeliveryToken {
  if (committee.length === 0) throw new Error("RDT committee cannot be empty");
  const digest = rdtDigest(input);
  const signatures = committee
    .map(({ id, key }) => researchSign("rdt-vote", `${id}:${key}`, digest))
    .sort();
  const aggregatedSig = domainHash("rdt-aggregate", digest, ...signatures);
  return {
    ...input,
    codec: "rs-gf256",
    signerIds: committee.map(({ id }) => id),
    signerBitmap: bitmapFromIndices(
      committee.map(({ registryIndex }) => registryIndex),
      registrySize,
    ),
    aggregatedSig,
    negativeMessagePoint: "0x",
  };
}

export function verifyResearchRdt(
  token: ResourceDeliveryToken,
  keysById: ReadonlyMap<Hex, string>,
  minimumSigners: number,
): boolean {
  if (countBitmapBits(token.signerBitmap) < minimumSigners) return false;
  const digest = rdtDigest(token);
  const signatures: Hex[] = [];
  for (const signerId of token.signerIds) {
    const key = keysById.get(signerId);
    if (key === undefined) return false;
    const signature = researchSign("rdt-vote", `${signerId}:${key}`, digest);
    if (!researchVerify("rdt-vote", `${signerId}:${key}`, digest, signature)) return false;
    signatures.push(signature);
  }
  const expected = domainHash("rdt-aggregate", digest, ...signatures.sort());
  return expected.toLowerCase() === token.aggregatedSig.toLowerCase();
}
