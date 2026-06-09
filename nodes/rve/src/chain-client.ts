import { ChainClient, type ChainClientOptions } from "@decrb/node-common";
import type { Hex, ResourceDeliveryToken } from "@decrb/shared";

export class RVEChainClient extends ChainClient {
  readonly rveId: Hex;

  constructor(options: ChainClientOptions, rveId: Hex) {
    super(options);
    this.rveId = rveId;
  }

  listenTaskAssigned(
    callback: (taskId: Hex, teeId: Hex, committee: Hex[], committeeIndex: number) => Promise<void>,
  ): void {
    this.listen(this.task, "TaskAssigned", async (taskId, teeId, rveCommittee) => {
      const committee = rveCommittee as Hex[];
      const committeeIndex = committee.findIndex((id) => id.toLowerCase() === this.rveId.toLowerCase());
      if (committeeIndex >= 0) {
        await callback(taskId as Hex, teeId as Hex, committee, committeeIndex);
      }
    });
  }

  async submitRDT(token: ResourceDeliveryToken): Promise<void> {
    await this.sendPrepared(
      this.task.certifyResource(token.taskId, [
        token.taskId,
        token.teeId,
        token.refsRoot,
        token.hBundle,
        token.codec,
        token.n,
        token.k,
        token.aggregatedSig,
        token.signerBitmap,
        token.negativeMessagePoint,
      ]),
    );
  }
}
