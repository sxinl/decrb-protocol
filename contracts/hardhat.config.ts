import "@nomicfoundation/hardhat-toolbox";
import "@typechain/hardhat";

import { config as dotenvConfig } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { HardhatUserConfig } from "hardhat/config";

dotenvConfig({ path: "../.env" });

const generatedAccountsPath = resolve("../config/generated-accounts.json");
const generatedPrivateKey = existsSync(generatedAccountsPath)
  ? (
      JSON.parse(readFileSync(generatedAccountsPath, "utf8")) as {
        accounts: Array<{ role: string; privateKey: string }>;
      }
    ).accounts.find((account) => account.role === "deployer")?.privateKey
  : undefined;
const generatedAccounts = existsSync(generatedAccountsPath)
  ? (
      JSON.parse(readFileSync(generatedAccountsPath, "utf8")) as {
        accounts: Array<{ role: string; privateKey: string }>;
      }
    ).accounts
  : [];
const maybePrivateKey = process.env.PRIVATE_KEY ?? generatedPrivateKey;
const gethAccounts =
  maybePrivateKey && /^0x[0-9a-fA-F]{64}$/.test(maybePrivateKey)
    ? [maybePrivateKey]
    : [];

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  networks: {
    hardhat: {
      chainId: 1337,
      accounts: generatedAccounts.length === 0
        ? undefined
        : generatedAccounts.map((account) => ({
            privateKey: account.privateKey,
            balance: "1000000000000000000000",
          })),
    },
    localhost: {
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.CHAIN_ID ?? "1337"),
    },
    "geth-poa": {
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.CHAIN_ID ?? "1337"),
      accounts: gethAccounts,
      gasPrice: "auto",
    },
    "besu-qbft": {
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.CHAIN_ID ?? "1337"),
      accounts: gethAccounts,
      gasPrice: "auto",
    },
  },
  typechain: {
    outDir: "typechain-types",
    target: "ethers-v6",
  },
  paths: {
    sources: "contracts",
    tests: "test",
    cache: "cache",
    artifacts: "artifacts",
  },
};

export default config;
