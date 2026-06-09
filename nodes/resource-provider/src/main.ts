#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { ResourceManager } from "./resource-manager.ts";
import { DeliveryServer } from "./delivery-server.ts";

async function main(): Promise<void> {
  const storage = process.env.RESOURCE_STORAGE ?? "./runtime-data/resources";
  const manager = new ResourceManager(storage);
  const resourceFile = process.env.RESOURCE_FILE;
  if (resourceFile) {
    const sid = process.env.RESOURCE_SID ?? "demo-resource";
    const version = process.env.RESOURCE_VERSION ?? "v1";
    const n = Number(process.env.ERASURE_N ?? "6");
    const k = Number(process.env.ERASURE_K ?? "4");
    const descriptor = await manager.putResource(sid, version, new Uint8Array(await readFile(resourceFile)), n, k);
    console.log(JSON.stringify({ level: "info", message: "resource indexed", descriptor }));
  }
  new DeliveryServer(manager, Number(process.env.RESOURCE_PORT ?? "9100")).start();
}

main().catch((error) => {
  console.error(JSON.stringify({ level: "error", name: "resource-provider", error: String(error) }));
  process.exitCode = 1;
});
