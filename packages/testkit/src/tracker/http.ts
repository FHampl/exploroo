/** The fake tracker behind an address, as a hosted connector is. It lives in the process of the test. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { createTracker } from "./tracker.js";

export async function startHttpTracker(log: string): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer(async (request, response) => {
    // Without sessions every request gets a server of its own.
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    await createTracker(log).connect(transport as Transport);
    await transport.handleRequest(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
