#!/usr/bin/env node
import { access, readFile } from "node:fs/promises";

import { parseSecurityProfile } from "../packages/shared/src/index.ts";

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const profile = parseSecurityProfile(process.argv[2]);
  const secure = process.env.SECURE_EXPERIMENT === "1";
  const checks: Check[] = [];
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  checks.push({ name: "node", ok: nodeMajor >= 20, detail: process.versions.node });
  checks.push({
    name: "contracts",
    ok: await exists(process.env.CONTRACT_ADDRESSES_PATH ?? "config/contract-addresses.json"),
    detail: process.env.CONTRACT_ADDRESSES_PATH ?? "config/contract-addresses.json",
  });

  if (secure) {
    const addressesPath = process.env.CONTRACT_ADDRESSES_PATH ?? "config/contract-addresses.json";
    let addresses: { secureMode?: boolean; localProofVerifier?: string } = {};
    if (await exists(addressesPath)) {
      addresses = JSON.parse(await readFile(addressesPath, "utf8")) as typeof addresses;
    }
    checks.push({
      name: "secure-contracts",
      ok: addresses.secureMode === true,
      detail: addressesPath,
    });
    const privateKeyFile = process.env.PRIVATE_KEY_FILE ?? "";
    const blsKeyFile = process.env.BLS_SECRET_KEY_FILE ?? "";
    checks.push({ name: "private-key-file", ok: Boolean(privateKeyFile) && await exists(privateKeyFile), detail: privateKeyFile });
    checks.push({ name: "bls-key-file", ok: Boolean(blsKeyFile) && await exists(blsKeyFile), detail: blsKeyFile });
    checks.push({
      name: "bls-cli",
      ok: await exists(process.env.DECRB_BLS_CLI ?? "shared/build-secure/decrb-bls"),
      detail: process.env.DECRB_BLS_CLI ?? "shared/build-secure/decrb-bls",
    });
    checks.push({
      name: "sgx-enclave-device",
      ok: await exists("/dev/sgx_enclave"),
      detail: "/dev/sgx_enclave",
    });
    checks.push({
      name: "sgx-provision-device",
      ok: await exists("/dev/sgx_provision"),
      detail: "/dev/sgx_provision",
    });
    if (profile === "enhanced") {
      const enhancedVerifier = Boolean(
        addresses.localProofVerifier
          && !/^0x0{40}$/i.test(addresses.localProofVerifier),
      );
      checks.push({
        name: "enhanced-proof-verifier",
        ok: enhancedVerifier,
        detail: "contract-addresses.json localProofVerifier",
      });
    }
  }

  console.log(JSON.stringify({ profile, secure, checks }, null, 2));
  if (checks.some((check) => !check.ok)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
