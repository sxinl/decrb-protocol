import { readFile } from "node:fs/promises";

import type { Hex } from "./types.ts";

export interface ContractAddresses {
  registry: Hex;
  task: Hex;
  audit: Hex;
  payment: Hex;
  verifier: Hex;
  attestation?: Hex;
  localProofVerifier?: Hex;
  secureMode?: boolean;
  deployBlock: number;
  chainId: number;
}

export type SecurityProfile = "basic" | "lite" | "enhanced";

export function parseSecurityProfile(value = process.env.SECURITY_PROFILE ?? "lite"): SecurityProfile {
  const normalized = value.trim().toLowerCase();
  if (normalized === "basic" || normalized === "ordinary" || normalized === "decrb") return "basic";
  if (normalized === "lite" || normalized === "pose-lite") return "lite";
  if (normalized === "enhanced" || normalized === "pose-enhanced") return "enhanced";
  throw new Error(`Unsupported SECURITY_PROFILE: ${value}`);
}

export async function loadContractAddresses(path: string): Promise<ContractAddresses> {
  const parsed = JSON.parse(await readFile(path, "utf8")) as Partial<ContractAddresses>;
  for (const field of ["registry", "task", "audit", "payment", "verifier"] as const) {
    if (typeof parsed[field] !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(parsed[field])) {
      throw new Error(`Invalid or missing contract address: ${field}`);
    }
  }
  if (!Number.isInteger(parsed.chainId) || !Number.isInteger(parsed.deployBlock)) {
    throw new Error("contract-addresses.json must include chainId and deployBlock");
  }
  return parsed as ContractAddresses;
}

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

export function envHex(name: string): Hex {
  const value = requiredEnv(name);
  if (!/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new Error(`${name} must be a 0x-prefixed hexadecimal value`);
  }
  return value as Hex;
}
