import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { AbiCoder, sha256 } from "ethers";

import type { Hex } from "./types.ts";

const execFileAsync = promisify(execFile);
const abi = AbiCoder.defaultAbiCoder();

export interface MclKeyMaterial {
  secretKey: Hex;
  publicKey: Hex;
  proofOfPossession: Hex;
  negativePopMessagePoint: Hex;
}

export interface MclSignature {
  signature: Hex;
  negativeMessagePoint: Hex;
}

export class MclBlsCli {
  constructor(private readonly executable = process.env.DECRB_BLS_CLI ?? "decrb-bls") {}

  async keygen(): Promise<MclKeyMaterial> {
    return this.run<MclKeyMaterial>(["keygen"]);
  }

  async sign(secretKey: Hex, digest: Hex): Promise<MclSignature> {
    return this.run<MclSignature>(["sign", secretKey, digest]);
  }

  async aggregate(signatures: Hex[]): Promise<Hex> {
    if (signatures.length === 0) throw new Error("Cannot aggregate zero BLS signatures");
    return (await this.run<{ signature: Hex }>(["aggregate", ...signatures])).signature;
  }

  async verify(publicKey: Hex, digest: Hex, signature: Hex): Promise<boolean> {
    return (await this.run<{ valid: boolean }>(["verify", publicKey, digest, signature])).valid;
  }

  private async run<T>(arguments_: string[]): Promise<T> {
    const { stdout } = await execFileAsync(this.executable, arguments_, {
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return JSON.parse(stdout) as T;
  }
}

export function solidityRdtDigest(input: {
  taskId: Hex;
  teeId: Hex;
  refsRoot: Hex;
  hBundle: Hex;
  n: number;
  k: number;
  signerBitmap: Hex;
}): Hex {
  return sha256(
    abi.encode(
      ["string", "bytes32", "bytes32", "bytes32", "bytes32", "uint16", "uint16", "bytes"],
      [
        "DEC-RB:RDT:v2",
        input.taskId,
        input.teeId,
        input.refsRoot,
        input.hBundle,
        input.n,
        input.k,
        input.signerBitmap,
      ],
    ),
  ) as Hex;
}

export function solidityPotcDigest(input: {
  taskId: Hex;
  teeId: Hex;
  vseId: Hex;
  rdtDigest: Hex;
  hReceipt: Hex;
  tl1Root: Hex;
  tl2Root: Hex;
  outCommit: Hex;
  traceLength: number;
}): Hex {
  return sha256(
    abi.encode(
      [
        "string",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "uint32",
      ],
      [
        "DEC-RB:PoTC:v2",
        input.taskId,
        input.teeId,
        input.vseId,
        input.rdtDigest,
        input.hReceipt,
        input.tl1Root,
        input.tl2Root,
        input.outCommit,
        input.traceLength,
      ],
    ),
  ) as Hex;
}
