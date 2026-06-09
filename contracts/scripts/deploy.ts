import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { ethers, network } from "hardhat";

async function main(): Promise<void> {
  const [defaultSigner] = await ethers.getSigners();
  if (!defaultSigner) throw new Error("No deployment signer available");
  const deployer = process.env.PRIVATE_KEY
    ? new ethers.Wallet(process.env.PRIVATE_KEY, ethers.provider)
    : defaultSigner;
  console.log(`Deploying DEC-RB contracts on ${network.name} with ${deployer.address}`);

  const secureMode = process.env.SECURE_CRYPTO === "1";
  const localProofVerifier = process.env.LOCAL_PROOF_VERIFIER ?? ethers.ZeroAddress;
  const verifier = secureMode
    ? await (await ethers.getContractFactory("BLS12381CryptoVerifier", deployer)).deploy(
        localProofVerifier,
      )
    : await (await ethers.getContractFactory("ResearchCryptoVerifier", deployer)).deploy();
  await verifier.waitForDeployment();

  let attestationAddress = ethers.ZeroAddress;
  if (secureMode) {
    const verifierAccounts = (process.env.DCAP_VERIFIER_ADDRESSES ?? deployer.address)
      .split(",")
      .map((value) => value.trim());
    const threshold = Number(process.env.DCAP_VERIFIER_THRESHOLD ?? "1");
    const Attestation = await ethers.getContractFactory("AttestationRegistry", deployer);
    const attestation = await Attestation.deploy(verifierAccounts, threshold);
    await attestation.waitForDeployment();
    attestationAddress = await attestation.getAddress();
  }

  const Registry = await ethers.getContractFactory("RegistryContract", deployer);
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  await (await registry.configureSecurity(await verifier.getAddress(), attestationAddress, secureMode)).wait();

  const Payment = await ethers.getContractFactory("PaymentContract", deployer);
  const payment = await Payment.deploy();
  await payment.waitForDeployment();

  const Task = await ethers.getContractFactory("TaskContract", deployer);
  const task = await Task.deploy(await registry.getAddress(), await payment.getAddress(), await verifier.getAddress());
  await task.waitForDeployment();

  const Audit = await ethers.getContractFactory("AuditContract", deployer);
  const audit = await Audit.deploy(await registry.getAddress(), await verifier.getAddress());
  await audit.waitForDeployment();

  await (await payment.setTaskContract(await task.getAddress())).wait();
  await (await task.setAuditContract(await audit.getAddress())).wait();
  await (await audit.setTaskContract(await task.getAddress())).wait();

  const block = await ethers.provider.getBlock("latest");
  const addresses = {
    registry: await registry.getAddress(),
    verifier: await verifier.getAddress(),
    attestation: attestationAddress,
    localProofVerifier,
    secureMode,
    payment: await payment.getAddress(),
    task: await task.getAddress(),
    audit: await audit.getAddress(),
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    deployBlock: block?.number ?? 0,
  };
  const output = resolve("../config/contract-addresses.json");
  await mkdir(resolve("../config"), { recursive: true });
  await writeFile(output, `${JSON.stringify(addresses, null, 2)}\n`);
  console.log(JSON.stringify(addresses, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
