import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildMerkleTree,
  bytesToHex,
  encodeReedSolomon,
  hashObject,
  sha256Hex,
  type ResourceDescriptor,
} from "@decrb/shared";

export class ResourceManager {
  private readonly storageRoot: string;

  constructor(storageRoot: string) {
    this.storageRoot = storageRoot;
  }

  async putResource(
    sid: string,
    version: string,
    data: Uint8Array,
    n = 6,
    k = 4,
  ): Promise<ResourceDescriptor> {
    const encoded = encodeReedSolomon(data, n, k);
    const directory = this.resourceDirectory(sid, version);
    await mkdir(directory, { recursive: true });
    const shardRoots = encoded.shards.map((shard) => sha256Hex(shard));
    const bundleRoot = buildMerkleTree(shardRoots).root;
    const descriptor: ResourceDescriptor = {
      sid,
      version,
      refsRoot: hashObject({
        sid,
        version,
        bundleRoot,
        codec: "rs-gf256",
        n,
        k,
        byteLength: encoded.originalLength,
      }),
      byteLength: encoded.originalLength,
      codec: "rs-gf256",
      n,
      k,
      shardRoots,
      bundleRoot,
    };
    await Promise.all(
      encoded.shards.map((shard, index) =>
        writeFile(join(directory, `shard-${String(index).padStart(3, "0")}.bin`), shard),
      ),
    );
    await writeFile(join(directory, "descriptor.json"), JSON.stringify(descriptor, null, 2));
    await writeFile(join(directory, "original.sha256"), `${bytesToHex(new Uint8Array(Buffer.from(data)))}\n`);
    return descriptor;
  }

  async getDescriptor(sid: string, version: string): Promise<ResourceDescriptor> {
    return JSON.parse(await readFile(join(this.resourceDirectory(sid, version), "descriptor.json"), "utf8"));
  }

  async getShard(sid: string, version: string, index: number): Promise<Uint8Array> {
    const path = join(this.resourceDirectory(sid, version), `shard-${String(index).padStart(3, "0")}.bin`);
    return new Uint8Array(await readFile(path));
  }

  private resourceDirectory(sid: string, version: string): string {
    const cleanSid = sid.replace(/[^a-zA-Z0-9._-]/g, "_");
    const cleanVersion = version.replace(/[^a-zA-Z0-9._-]/g, "_");
    return join(this.storageRoot, cleanSid, cleanVersion);
  }
}
