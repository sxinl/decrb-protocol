import { expect } from "chai";
import { ethers } from "hardhat";

const id = (value: string) => ethers.encodeBytes32String(value).slice(0, 66);

describe("production security controls", () => {
  it("requires quorum-attested evidence for secure entity registration and rejects replay", async () => {
    const [owner, qvlVerifier, rve] = await ethers.getSigners();
    const Research = await ethers.getContractFactory("ResearchCryptoVerifier");
    const crypto = await Research.deploy();
    const Attestation = await ethers.getContractFactory("AttestationRegistry");
    const attestation = await Attestation.deploy([qvlVerifier.address], 1);
    const Registry = await ethers.getContractFactory("RegistryContract");
    const registry = await Registry.deploy();
    await registry.configureSecurity(await crypto.getAddress(), await attestation.getAddress(), true);

    await expect(
      registry.connect(rve).registerRVE(id("legacy"), "0x12", "0x34", id("operator"), id("cpu"), {
        value: ethers.parseEther("0.02"),
      }),
    ).to.be.revertedWithCustomError(registry, "SecureRegistrationRequired");

    const block = await ethers.provider.getBlock("latest");
    const entityId = id("rve-secure");
    const reportData = ethers.sha256(ethers.toUtf8Bytes("quote-bound-tls-key"));
    const evidence = [
      entityId,
      ethers.sha256(ethers.toUtf8Bytes("raw-dcap-quote")),
      reportData,
      id("mrenclave"),
      id("mrsigner"),
      1,
      7,
      1,
      block!.timestamp,
      block!.timestamp + 3600,
      false,
    ] as const;
    const digest = await attestation.evidenceDigest(evidence);
    const signature = await qvlVerifier.signMessage(ethers.getBytes(digest));
    await attestation.submit(evidence, [signature]);
    await expect(attestation.submit(evidence, [signature]))
      .to.be.revertedWithCustomError(attestation, "InvalidEvidence");

    await registry.connect(rve).registerRVESecure(
      entityId,
      "0x1234",
      "0xabcd",
      "0x",
      id("operator-a"),
      id("cpu-sgx"),
      reportData,
      digest,
      { value: ethers.parseEther("0.02") },
    );
    await registry.activate(2, entityId);
    expect(await registry.isActiveRVE(entityId)).to.equal(true);
  });

  it("fails closed for malformed BLS inputs and missing enhanced-proof verifier", async () => {
    const Verifier = await ethers.getContractFactory("BLS12381CryptoVerifier");
    const verifier = await Verifier.deploy(ethers.ZeroAddress);
    expect(await verifier.verifyLocalProof(id("statement"), ethers.randomBytes(64))).to.equal(false);
    expect(
      await verifier.verifyRDT(id("digest"), "0x1234", "0x", ["0x1234"], 1),
    ).to.equal(false);
  });
});
