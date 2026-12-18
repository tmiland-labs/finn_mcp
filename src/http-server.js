#!/usr/bin/env node
// HTTP server wrapper for the FINN.no MCP server
// Exposes the MCP over HTTP on a configurable port, mirroring the prisjakt-mpc pattern.

import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registerTools } from "./tools/index.js";

const PORT = parseInt(process.env.PORT || "8005");
const MCP_PATH_TOKEN = process.env.MCP_PATH_TOKEN || "finn-no-mcp";

/**
 * Create a fresh McpServer instance with all tools registered.
 */
function createMcpServer() {
  const server = new McpServer({
    name: "finn-mcp-server",
    version: "1.0.0",
  });
  registerTools(server);
  return server;
}

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);

  // Only accept POST to /mcp/<token>
  if (req.method !== "POST" || url.pathname !== `/mcp/${MCP_PATH_TOKEN}`) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Not found" },
        id: null,
      }),
    );
    return;
  }

  // Convert Node.js request body to string
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString();

  // Create a fresh MCP server + transport per request (stateless mode)
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: no session tracking
  });

  try {
    await server.connect(transport);

    // Parse the body as JSON-RPC
    const parsedBody = JSON.parse(body);

    // Delegate to the transport's handleRequest
    await transport.handleRequest(req, res, parsedBody);
  } catch (err) {
    console.error("HTTP request error:", err);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Internal error" },
          id: null,
        }),
      );
    }
  }
});

httpServer.listen(PORT, () => {
  console.error(`FINN.no MCP HTTP server running on port ${PORT}`);
  console.error(`Endpoint: POST /mcp/${MCP_PATH_TOKEN}`);
});