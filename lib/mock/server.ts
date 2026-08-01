import { createServer, type Server } from "node:http";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { createMockHandler, type MockHandlerOptions } from "./mock-handler";

export type MockServerHandle = {
  port: number;
  url: string;
  close: () => Promise<void>;
};

async function readBody(
  request: import("node:http").IncomingMessage,
  wanted: boolean
): Promise<unknown> {
  if (!wanted || request.method === "GET" || request.method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    // A mock is a convenience, not an ingestion endpoint.
    if (size > 1_048_576) throw new Error("Request body is too large.");
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim().length === 0) return undefined;
  return JSON.parse(text) as unknown;
}

/**
 * Thin `node:http` shell around the pure handler. Binds to loopback only — a
 * mock exists to serve the local pipeline, never a network.
 */
export async function startMockServer(
  content: TestingProjectContent,
  options: MockHandlerOptions & { port?: number; host?: string } = {}
): Promise<MockServerHandle> {
  const handle = createMockHandler(content, options);
  const host = options.host ?? "127.0.0.1";

  const server: Server = createServer((request, response) => {
    // The body is read only when a store is active. Without one the handler
    // ignores it, and buffering every request would slow the common case.
    readBody(request, Boolean(options.store))
      .then((body) => {
        const result = handle({
          method: request.method ?? "GET",
          url: request.url ?? "/",
          body,
        });
        const send = () => {
          response.writeHead(result.status, result.headers);
          response.end(result.body);
        };
        // The handler stays pure and reports a delay; sleeping is the
        // transport's job, which is what makes latency injection testable.
        if (result.delayMs && result.delayMs > 0) setTimeout(send, result.delayMs);
        else send();
      })
      .catch(() => {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "Malformed request body." }));
      });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, host, () => resolve());
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  return {
    port,
    url: `http://${host}:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
