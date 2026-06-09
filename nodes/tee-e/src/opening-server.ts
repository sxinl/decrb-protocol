import { createServer, type ServerResponse } from "node:http";

import type { Hex } from "@decrb/shared";

import { EnclaveRuntime } from "./enclave-runtime.ts";

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

export class OpeningServer {
  private readonly runtime: EnclaveRuntime;
  private readonly signingKey: string;
  private readonly port: number;

  constructor(
    runtime: EnclaveRuntime,
    signingKey: string,
    port = 9200,
  ) {
    this.runtime = runtime;
    this.signingKey = signingKey;
    this.port = port;
  }

  start(): void {
    createServer((request, response) => {
      try {
        const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
        if (request.method === "GET" && url.pathname === "/health") {
          json(response, 200, { ok: true });
          return;
        }
        const openingMatch = url.pathname.match(/^\/tasks\/(0x[0-9a-fA-F]+)\/openings\/(\d+)$/);
        if (request.method === "GET" && openingMatch) {
          json(response, 200, this.runtime.opening(openingMatch[1] as Hex, Number(openingMatch[2])));
          return;
        }
        const proofMatch = url.pathname.match(/^\/tasks\/(0x[0-9a-fA-F]+)\/local-proofs\/(\d+)$/);
        if (request.method === "GET" && proofMatch) {
          json(
            response,
            200,
            this.runtime.localProof(proofMatch[1] as Hex, Number(proofMatch[2]), this.signingKey),
          );
          return;
        }
        const groupMatch = url.pathname.match(/^\/tasks\/(0x[0-9a-fA-F]+)\/groups\/(\d+)$/);
        if (request.method === "GET" && groupMatch) {
          json(response, 200, this.runtime.groupOpening(groupMatch[1] as Hex, Number(groupMatch[2])));
          return;
        }
        json(response, 404, { error: "not found" });
      } catch (error) {
        json(response, 500, { error: String(error) });
      }
    }).listen(this.port);
  }
}
