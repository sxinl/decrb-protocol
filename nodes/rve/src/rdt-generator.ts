import {
  bitmapFromIndices,
  createResearchRdt,
  MclBlsCli,
  solidityRdtDigest,
  type Hex,
  type ResourceDeliveryToken,
} from "@decrb/shared";

export class RDTGenerator {
  private readonly rveId: Hex;
  private readonly researchKey: string;
  private readonly registryIndex: number;
  private readonly registrySize: number;
  private readonly backend: "research" | "mcl";
  private readonly mclSecretKey: Hex | undefined;
  private readonly mcl: MclBlsCli;

  constructor(
    rveId: Hex,
    researchKey: string,
    registryIndex: number,
    registrySize: number,
    backend: "research" | "mcl" = "research",
    mclSecretKey?: Hex,
    mcl = new MclBlsCli(),
  ) {
    this.rveId = rveId;
    this.researchKey = researchKey;
    this.registryIndex = registryIndex;
    this.registrySize = registrySize;
    this.backend = backend;
    this.mclSecretKey = mclSecretKey;
    this.mcl = mcl;
  }

  async generate(input: {
    taskId: Hex;
    teeId: Hex;
    refsRoot: Hex;
    hBundle: Hex;
    n: number;
    k: number;
    committeeIndex?: number;
    committeeSize?: number;
  }): Promise<ResourceDeliveryToken> {
    if (this.backend === "mcl") {
      if (!this.mclSecretKey) throw new Error("BLS_SECRET_KEY is required for mcl backend");
      const committeeSize = input.committeeSize ?? 1;
      const committeeIndex = input.committeeIndex ?? 0;
      const signerBitmap = bitmapFromIndices(
        Array.from({ length: committeeSize }, (_, index) => index),
        committeeSize,
      );
      const digest = solidityRdtDigest({ ...input, signerBitmap });
      const signed = await this.mcl.sign(this.mclSecretKey, digest);
      return {
        taskId: input.taskId,
        teeId: input.teeId,
        refsRoot: input.refsRoot,
        hBundle: input.hBundle,
        n: input.n,
        k: input.k,
        codec: "rs-gf256",
        signerIds: [this.rveId],
        signerBitmap,
        aggregatedSig: signed.signature,
        negativeMessagePoint: signed.negativeMessagePoint,
      };
    }
    return createResearchRdt(
      input,
      [{
        id: this.rveId,
        key: this.researchKey,
        registryIndex: input.committeeIndex ?? this.registryIndex,
      }],
      input.committeeSize ?? this.registrySize,
    );
  }
}
