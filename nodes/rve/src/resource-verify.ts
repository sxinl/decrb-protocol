import {
  buildMerkleTree,
  decodeReedSolomon,
  sha256Hex,
  type ResourceDescriptor,
} from "@decrb/shared";

export interface VerifiedResource {
  descriptor: ResourceDescriptor;
  shards: Array<{ index: number; shard: Uint8Array }>;
  resource: Uint8Array;
}

export class ResourceVerifier {
  private readonly providerUrl: string;

  constructor(providerUrl: string) {
    this.providerUrl = providerUrl;
  }

  async verify(sid: string, version: string, expectedRefsRoot?: string): Promise<VerifiedResource> {
    const descriptor = await this.fetchJson<ResourceDescriptor>(`/resources/${sid}/${version}/descriptor`);
    if (descriptor.codec !== "rs-gf256") throw new Error(`Unsupported codec ${descriptor.codec}`);
    if (
      expectedRefsRoot
        && descriptor.refsRoot.toLowerCase() !== expectedRefsRoot.toLowerCase()
    ) {
      throw new Error("Resource descriptor refsRoot does not match the task");
    }
    if (descriptor.n <= descriptor.k || descriptor.k < 1) throw new Error("Invalid erasure parameters");
    const bundleRoot = buildMerkleTree(descriptor.shardRoots).root;
    if (bundleRoot.toLowerCase() !== descriptor.bundleRoot.toLowerCase()) {
      throw new Error("Descriptor bundleRoot does not match shard roots");
    }

    const shards: Array<{ index: number; shard: Uint8Array }> = [];
    for (let index = 0; index < descriptor.k; index += 1) {
      const shard = await this.fetchBytes(`/resources/${sid}/${version}/shards/${index}`);
      if (sha256Hex(shard).toLowerCase() !== descriptor.shardRoots[index]!.toLowerCase()) {
        throw new Error(`Shard ${index} hash mismatch`);
      }
      shards.push({ index, shard });
    }
    const resource = decodeReedSolomon(shards, descriptor.n, descriptor.k, descriptor.byteLength);
    return { descriptor, shards, resource };
  }

  private async fetchJson<T>(path: string): Promise<T> {
    const response = await fetch(new URL(path, this.providerUrl));
    if (!response.ok) throw new Error(`Resource provider returned ${response.status}`);
    return response.json() as Promise<T>;
  }

  private async fetchBytes(path: string): Promise<Uint8Array> {
    const response = await fetch(new URL(path, this.providerUrl));
    if (!response.ok) throw new Error(`Resource provider returned ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}
