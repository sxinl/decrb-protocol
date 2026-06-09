import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { ResourceManager } from "./resource-manager.ts";

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

export class DeliveryServer {
  private readonly manager: ResourceManager;
  private readonly port: number;

  constructor(
    manager: ResourceManager,
    port: number,
  ) {
    this.manager = manager;
    this.port = port;
  }

  start(): void {
    createServer((request, response) => {
      this.route(request, response).catch((error) => {
        sendJson(response, 500, { error: String(error) });
      });
    }).listen(this.port, () => {
      console.log(JSON.stringify({ level: "info", name: "resource-provider", message: "listening", port: this.port }));
    });
  }

  private async route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { ok: true });
      return;
    }
    const matchDescriptor = url.pathname.match(/^\/resources\/([^/]+)\/([^/]+)\/descriptor$/);
    if (request.method === "GET" && matchDescriptor) {
      sendJson(response, 200, await this.manager.getDescriptor(matchDescriptor[1]!, matchDescriptor[2]!));
      return;
    }
    const matchShard = url.pathname.match(/^\/resources\/([^/]+)\/([^/]+)\/shards\/(\d+)$/);
    if (request.method === "GET" && matchShard) {
      const shard = await this.manager.getShard(matchShard[1]!, matchShard[2]!, Number(matchShard[3]));
      response.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": shard.byteLength,
      });
      response.end(Buffer.from(shard));
      return;
    }
    sendJson(response, 404, { error: "not found" });
  }
}
