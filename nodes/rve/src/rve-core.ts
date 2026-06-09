import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { Logger } from "@decrb/node-common";
import { sha256Hex, type Hex, type ResourceDeliveryPackage } from "@decrb/shared";

import { RVEChainClient } from "./chain-client.ts";
import { RDTGenerator } from "./rdt-generator.ts";
import { ResourceVerifier } from "./resource-verify.ts";

export interface RVECoreOptions {
  verifier: ResourceVerifier;
  rdtGenerator: RDTGenerator;
  chainClient: RVEChainClient;
  sid: string;
  version: string;
  refsRoot: Hex;
  rdtOutputPath?: string;
  coordinatorUrl?: string;
  logger?: Logger;
}

export class RVECore {
  private readonly options: RVECoreOptions;
  private readonly log: Logger;

  constructor(options: RVECoreOptions) {
    this.options = options;
    this.log = options.logger ?? new Logger("rve-core");
  }

  async certify(taskId: Hex, teeId: Hex, committee: Hex[] = [this.options.chainClient.rveId], committeeIndex = 0): Promise<void> {
    this.log.info("starting resource verification", { taskId, teeId });
    const verified = await this.options.verifier.verify(
      this.options.sid,
      this.options.version,
      this.options.refsRoot,
    );
    const token = await this.options.rdtGenerator.generate({
      taskId,
      teeId,
      refsRoot: this.options.refsRoot,
      hBundle: verified.descriptor.bundleRoot,
      n: verified.descriptor.n,
      k: verified.descriptor.k,
      committeeIndex,
      committeeSize: committee.length,
    });
    const deliveryPackage: ResourceDeliveryPackage = {
      token,
      resourceBase64: Buffer.from(verified.resource).toString("base64"),
      resourceSha256: sha256Hex(verified.resource),
    };
    if (this.options.rdtOutputPath) {
      await mkdir(dirname(this.options.rdtOutputPath), { recursive: true });
      await writeFile(this.options.rdtOutputPath, `${JSON.stringify(deliveryPackage, null, 2)}\n`);
    }
    if (this.options.coordinatorUrl) {
      const response = await fetch(new URL("/vote", this.options.coordinatorUrl), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...deliveryPackage,
          signerId: this.options.chainClient.rveId,
          committeeIndex,
        }),
      });
      if (!response.ok) throw new Error(`RVE coordinator rejected vote with ${response.status}`);
      this.log.info("rdt share submitted", { taskId, committeeIndex });
    } else {
      if (committee.length > 1) {
        throw new Error("RVE_COORDINATOR_URL is required for multi-signer secure committees");
      }
      await this.options.chainClient.submitRDT(token);
      this.log.info("rdt submitted", { taskId, hBundle: token.hBundle, signerBitmap: token.signerBitmap });
    }
  }
}
