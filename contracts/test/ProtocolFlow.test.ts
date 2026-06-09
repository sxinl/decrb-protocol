import { expect } from "chai";
import { ethers } from "hardhat";

const id = (value: string) => ethers.encodeBytes32String(value).slice(0, 66);

describe("DEC-RB + PoSE protocol flow", () => {
  async function deployFixture() {
    const [owner, requester, tee, rve, auditor] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("RegistryContract");
    const registry = await Registry.deploy();
    const Verifier = await ethers.getContractFactory("ResearchCryptoVerifier");
    const verifier = await Verifier.deploy();
    const Payment = await ethers.getContractFactory("PaymentContract");
    const payment = await Payment.deploy();
    const Task = await ethers.getContractFactory("TaskContract");
    const task = await Task.deploy(await registry.getAddress(), await payment.getAddress(), await verifier.getAddress());
    const Audit = await ethers.getContractFactory("AuditContract");
    const audit = await Audit.deploy(await registry.getAddress(), await verifier.getAddress());
    await payment.setTaskContract(await task.getAddress());
    await task.setAuditContract(await audit.getAddress());
    await audit.setTaskContract(await task.getAddress());
    return { owner, requester, tee, rve, auditor, registry, verifier, payment, task, audit };
  }

  async function runProfile(level: 0 | 1 | 2) {
    const { owner, requester, tee, rve, auditor, registry, task, audit } = await deployFixture();
    const vseId = id("vse_v1");
    const teeId = id("tee_0");
    const rveId = id("rve_0");
    const auditorId = id("audit_0");
    await registry.registerVSE(vseId, id("mr_vse"), [id("Hash")], id("semantics"), id("int8"), ethers.ZeroAddress);
    await registry.activate(1, vseId);
    await registry.connect(tee).registerTEE(teeId, id("mr_tee"), id("pk_att"), vseId, id("op_b"), { value: ethers.parseEther("0.02") });
    await registry.activate(0, teeId);
    await registry.connect(rve).registerRVE(rveId, "0x1234", "0xabcd", id("op_a"), id("cpu"), { value: ethers.parseEther("0.02") });
    await registry.activate(2, rveId);
    await registry.connect(auditor).registerAuditor(auditorId, id("op_c"), "0x7777", { value: ethers.parseEther("0.02") });
    await registry.activate(3, auditorId);

    const auditPolicy = level === 0
      ? [0, 0, 0, 0]
      : level === 1
        ? [1, 0, 0, 1]
        : [1, 1, 1, 1];
    const submit = await task.connect(requester).submitTask(
      vseId,
      id("graph"),
      id("refs"),
      id("input_policy"),
      id("output_policy"),
      auditPolicy,
      [level, 1, level === 0 ? 0 : 1, id(`policy_${level}`)],
      Math.floor(Date.now() / 1000) + 3600,
      { value: ethers.parseEther("0.05") },
    );
    const receipt = await submit.wait();
    const event = receipt!.logs
      .map((log) => {
        try {
          return task.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((parsed) => parsed?.name === "TaskSubmitted");
    const taskId = event!.args.taskId;

    await task.assignExecutor(taskId, id("seed"));
    await task.connect(requester).certifyResource(taskId, [
      taskId,
      teeId,
      id("refs"),
      id("bundle"),
      "rs-gf256",
      6,
      4,
      ethers.randomBytes(32),
      "0x01",
      "0x",
    ]);
    const eventHash = id(`event_${level}`);
    const groupRoot = id(`group_${level}`);
    await task.connect(tee).commitTrace(
      taskId,
      id("receipt"),
      ethers.randomBytes(32),
      "0x",
      eventHash,
      groupRoot,
      id("out"),
      1,
      1,
    );

    if (level !== 0) {
      await task.generateChallenge(taskId, id("beacon"));
      await audit.submitOpening(taskId, 0, eventHash, [], [], "0x01");
      if (level === 2) {
        await audit.submitGroupOpening(taskId, 0, groupRoot, [], []);
        await audit.submitLocalProof(taskId, 0, id("statement"), ethers.randomBytes(32));
      }
      await audit.connect(auditor).submitAuditVote(taskId, true, id("evidence"));
      await audit.aggregateVotes(taskId, ethers.randomBytes(32));
    }
    expect(await task.getTaskStatus(taskId)).to.equal(7);
    await task.connect(requester).finalizeResult(taskId, "ipfs://encrypted-result");
    expect(await task.getTaskStatus(taskId)).to.equal(9);
  }

  it("completes the basic DEC-RB + PoTC profile", async () => {
    await runProfile(0);
  });

  it("completes the PoSE-Lite profile with challenged L1 openings", async () => {
    await runProfile(1);
  });

  it("completes the PoSE-Enhanced interaction profile with L1, L2, and local proofs", async () => {
    await runProfile(2);
  });

  it("rejects an accepting Enhanced vote when challenged evidence is missing", async () => {
    const { requester, tee, rve, auditor, registry, task, audit } = await deployFixture();
    const vseId = id("vse_v1");
    const teeId = id("tee_0");
    const rveId = id("rve_0");
    const auditorId = id("audit_0");
    await registry.registerVSE(vseId, id("mr_vse"), [id("Hash")], id("semantics"), id("int8"), ethers.ZeroAddress);
    await registry.activate(1, vseId);
    await registry.connect(tee).registerTEE(teeId, id("mr_tee"), id("pk_att"), vseId, id("op_b"), { value: ethers.parseEther("0.02") });
    await registry.activate(0, teeId);
    await registry.connect(rve).registerRVE(rveId, "0x1234", "0xabcd", id("op_a"), id("cpu"), { value: ethers.parseEther("0.02") });
    await registry.activate(2, rveId);
    await registry.connect(auditor).registerAuditor(auditorId, id("op_c"), "0x7777", { value: ethers.parseEther("0.02") });
    await registry.activate(3, auditorId);
    const tx = await task.connect(requester).submitTask(
      vseId, id("graph"), id("refs"), id("input"), id("output"),
      [1, 1, 1, 1], [2, 1, 1, id("enhanced")],
      Math.floor(Date.now() / 1000) + 3600,
      { value: ethers.parseEther("0.05") },
    );
    const receipt = await tx.wait();
    const submitted = receipt!.logs.map((log) => {
      try { return task.interface.parseLog(log); } catch { return null; }
    }).find((parsed) => parsed?.name === "TaskSubmitted");
    const taskId = submitted!.args.taskId;
    await task.assignExecutor(taskId, id("seed"));
    await task.connect(rve).certifyResource(taskId, [
      taskId, teeId, id("refs"), id("bundle"), "rs-gf256", 6, 4,
      ethers.randomBytes(32), "0x01", "0x",
    ]);
    await task.connect(tee).commitTrace(
      taskId, id("receipt"), ethers.randomBytes(32), "0x",
      id("event"), id("group"), id("out"), 1, 1,
    );
    await task.generateChallenge(taskId, id("beacon"));
    await expect(
      audit.connect(auditor).submitAuditVote(taskId, true, id("evidence")),
    ).to.be.revertedWithCustomError(audit, "InvalidOpening");
  });
});
