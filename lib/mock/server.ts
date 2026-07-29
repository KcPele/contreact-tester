import { createServer, type Server } from "node:http";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { createMockHandler, type MockHandlerOptions } from "./mock-handler";

export type MockServerHandle = {
  port: number;
  url: string;
  close: () => Promise<void>;
};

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
    const result = handle({
      method: request.method ?? "GET",
      url: request.url ?? "/",
    });
    response.writeHead(result.status, result.headers);
    response.end(result.body);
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
