#!/usr/bin/env node
import { parseSecurityProfile } from "../packages/shared/src/index.ts";

const profile = parseSecurityProfile(process.argv[2]);
const definitions = {
  basic: {
    proof: "DEC-RB + PoTC",
    rves: 1,
    auditors: 0,
    challenges: "none",
    localProof: "none",
  },
  lite: {
    proof: "DEC-RB + PoTC + PoSE-Lite",
    rves: 3,
    auditors: 3,
    challenges: "L1 trace openings",
    localProof: "none",
  },
  enhanced: {
    proof: "DEC-RB + PoTC + PoSE-Enhanced",
    rves: 3,
    auditors: 3,
    challenges: "L1 + L2 + critical events",
    localProof: "required",
  },
} as const;

console.log(JSON.stringify({ profile, ...definitions[profile] }, null, 2));
