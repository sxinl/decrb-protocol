import { ChainClient, type ChainClientOptions } from "@decrb/node-common";
import type { TaskManifest } from "@decrb/shared";
import { Interface, parseEther } from "ethers";

export class RequesterChainClient extends ChainClient {
  constructor(options: ChainClientOptions) {
    super(options);
  }

  async submitTask(manifest: TaskManifest): Promise<string> {
    const txPromise = this.task.submitTask(
      manifest.vseId,
      manifest.graphRoot,
      manifest.refsRoot,
      manifest.inputPolicyHash,
      manifest.outputPolicyHash,
      [
        manifest.auditPolicy.qL1,
        manifest.auditPolicy.qL2,
        manifest.auditPolicy.qCritical,
        manifest.auditPolicy.minAuditVotes,
      ],
      [
        manifest.proofPolicy.level,
        manifest.proofPolicy.minRveSigners,
        manifest.proofPolicy.minAuditors,
        manifest.proofPolicy.policyHash,
      ],
      manifest.deadline,
      { value: manifest.deposit === 0n ? parseEther("0.01") : manifest.deposit },
    );
    const receipt = await this.sendPrepared(txPromise);
    const iface = new Interface([
      "event TaskSubmitted(bytes32 indexed taskId,address indexed requester,bytes32 indexed vseId)",
    ]);
    for (const log of receipt.logs) {
      try {
        const parsed = iface.parseLog(log);
        if (parsed?.name === "TaskSubmitted") return parsed.args.taskId as string;
      } catch {
        // Ignore logs from other contracts in the same transaction.
      }
    }
    throw new Error("TaskSubmitted event not found");
  }

  listenTaskState(taskId: string, callback: (state: bigint) => Promise<void>): void {
    this.listen(this.task, "TaskStateChanged", async (seenTaskId, _previous, next) => {
      if (String(seenTaskId).toLowerCase() === taskId.toLowerCase()) {
        await callback(next as bigint);
      }
    });
  }
}
