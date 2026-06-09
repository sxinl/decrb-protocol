import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { MclBlsCli } from "@decrb/shared";

const output = resolve(process.argv[2] ?? "config/secure/bls-keys.json");
const count = Number(process.argv[3] ?? "7");
if (!Number.isInteger(count) || count < 1) throw new Error("key count must be a positive integer");

const cli = new MclBlsCli();
const keys = [];
for (let index = 0; index < count; index += 1) {
  keys.push(await cli.keygen());
}
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify({ generatedAt: new Date().toISOString(), keys }, null, 2)}\n`, {
  mode: 0o600,
});
console.log(`Wrote ${count} BLS12-381 key sets to ${output}`);
