/**
 * Hosted face: audit_palette over MCP Streamable HTTP, for clients that
 * can't start a local process (Claude on the web, desktop, and mobile).
 *
 * Stateless and filesystem-free: every POST builds a fresh server, answers
 * with JSON, and keeps nothing. audit_tokens is left out because it reads a
 * config file from the caller's disk, which a hosted server can't see.
 *
 * Written against Web standard Request and Response, so the same handler
 * runs on Cloudflare Workers (src/worker.ts), Deno, Bun, or Node 18+.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildPaletteServer } from "./mcp-core.js";
import pkg from "../package.json" with { type: "json" };

/** Most colors in one palette or ramp. Real chart palettes stop near 12. */
export const MAX_COLORS = 64;
/** Largest request body accepted, in bytes. */
export const MAX_BODY_BYTES = 32 * 1024;

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "mcp-session-id",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function json(status: number, body: unknown): Response {
  return withCors(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  );
}

function rpcError(status: number, message: string): Response {
  return json(status, { jsonrpc: "2.0", error: { code: -32600, message }, id: null });
}

/** Where the MCP endpoint lives on the host. */
export const MCP_PATH = "/mcp";

export async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);

  if (req.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));

  if (url.pathname === "/" && req.method === "GET") {
    return json(200, {
      name: "chart-color-audit",
      version: pkg.version,
      mcp: new URL(MCP_PATH, url).toString(),
      tools: ["audit_palette"],
      docs: "https://github.com/socraticstatic/chart-color-audit/blob/main/docs/connector.md",
      privacy: "https://github.com/socraticstatic/chart-color-audit/blob/main/docs/privacy.md",
    });
  }

  if (url.pathname !== MCP_PATH) return json(404, { error: "not found" });

  // Stateless: no session to resume and no server-initiated stream to open.
  if (req.method !== "POST") return rpcError(405, "Method not allowed. POST JSON-RPC to this endpoint.");

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return rpcError(413, `Request body over ${MAX_BODY_BYTES} bytes.`);
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return rpcError(413, `Request body over ${MAX_BODY_BYTES} bytes.`);
  }
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(text);
  } catch {
    return json(400, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
  }

  const server = buildPaletteServer({ maxColors: MAX_COLORS });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req, { parsedBody });
    return withCors(res);
  } finally {
    // The JSON response is complete once handleRequest returns.
    await server.close();
  }
}
