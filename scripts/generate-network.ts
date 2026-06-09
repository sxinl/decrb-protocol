import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { id, SigningKey, Wallet } from "ethers";

interface RoleAccount {
  role: string;
  privateKey: string;
  address: string;
}

const roles = [
  "sealer1",
  "sealer2",
  "sealer3",
  "deployer",
  "requester",
  "tee",
  "rve0",
  "rve1",
  "rve2",
  "auditor0",
  "auditor1",
  "auditor2",
];

function walletFor(role: string): RoleAccount {
  const privateKey = id(`decrb-protocol-v2:${role}`);
  const wallet = new Wallet(privateKey);
  return { role, privateKey, address: wallet.address };
}

function nodeKey(role: string): string {
  return id(`decrb-protocol-v2:nodekey:${role}`).slice(2);
}

function enode(role: string, host: string, port: number): string {
  const publicKey = new SigningKey(`0x${nodeKey(role)}`).publicKey;
  return `enode://${publicKey.slice(4)}@${host}:${port}`;
}

function cliqueExtraData(sealers: RoleAccount[]): string {
  const vanity = "00".repeat(32);
  const signers = sealers.map((account) => account.address.slice(2).toLowerCase()).join("");
  const signature = "00".repeat(65);
  return `0x${vanity}${signers}${signature}`;
}

async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function main(): Promise<void> {
  const accounts = roles.map(walletFor);
  const byRole = new Map(accounts.map((account) => [account.role, account]));
  const sealers = ["sealer1", "sealer2", "sealer3"].map((role) => byRole.get(role)!);
  const alloc = Object.fromEntries(
    accounts.map((account) => [
      account.address,
      { balance: "0x3635C9ADC5DEA00000" },
    ]),
  );
  const genesis = {
    config: {
      chainId: 1337,
      homesteadBlock: 0,
      eip150Block: 0,
      eip155Block: 0,
      eip158Block: 0,
      byzantiumBlock: 0,
      constantinopleBlock: 0,
      petersburgBlock: 0,
      istanbulBlock: 0,
      berlinBlock: 0,
      londonBlock: 0,
      clique: { period: 1, epoch: 30000 },
    },
    nonce: "0x0",
    timestamp: "0x0",
    extraData: cliqueExtraData(sealers),
    gasLimit: "0x1c9c380",
    difficulty: "0x1",
    mixHash: `0x${"00".repeat(32)}`,
    coinbase: `0x${"00".repeat(20)}`,
    alloc,
  };
  await writeText("config/genesis.json", `${JSON.stringify(genesis, null, 2)}\n`);
  await writeText("config/generated-accounts.json", `${JSON.stringify({ accounts }, null, 2)}\n`);
  await writeText("config/password.txt", "decrb\n");
  for (const role of ["sealer1", "sealer2", "sealer3"]) {
    await writeText(`config/nodekeys/${role}/key`, `${nodeKey(role)}\n`);
  }
  const env = [
    "CHAIN_ID=1337",
    `SEALER1_PRIVATE_KEY=${byRole.get("sealer1")!.privateKey}`,
    `SEALER2_PRIVATE_KEY=${byRole.get("sealer2")!.privateKey}`,
    `SEALER3_PRIVATE_KEY=${byRole.get("sealer3")!.privateKey}`,
    `SEALER1_ADDRESS=${byRole.get("sealer1")!.address}`,
    `SEALER2_ADDRESS=${byRole.get("sealer2")!.address}`,
    `SEALER3_ADDRESS=${byRole.get("sealer3")!.address}`,
    `SEALER1_ENODE=${enode("sealer1", "geth-sealer1", 30303)}`,
    `DEPLOYER_PRIVATE_KEY=${byRole.get("deployer")!.privateKey}`,
    `REQUESTER_PRIVATE_KEY=${byRole.get("requester")!.privateKey}`,
    `TEE_PRIVATE_KEY=${byRole.get("tee")!.privateKey}`,
    `RVE0_PRIVATE_KEY=${byRole.get("rve0")!.privateKey}`,
    `RVE1_PRIVATE_KEY=${byRole.get("rve1")!.privateKey}`,
    `RVE2_PRIVATE_KEY=${byRole.get("rve2")!.privateKey}`,
    `AUDITOR0_PRIVATE_KEY=${byRole.get("auditor0")!.privateKey}`,
    `AUDITOR1_PRIVATE_KEY=${byRole.get("auditor1")!.privateKey}`,
    `AUDITOR2_PRIVATE_KEY=${byRole.get("auditor2")!.privateKey}`,
    "RPC_URL=http://127.0.0.1:8545",
    "WS_URL=ws://127.0.0.1:8546",
  ];
  await writeText("config/generated.env", `${env.join("\n")}\n`);
  console.log("Generated config/genesis.json, config/generated.env, and deterministic test accounts.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
