// The hosted face, exercised through its fetch handler: the same Request and
// Response a Worker sees. It must speak stateless Streamable HTTP, offer
// audit_palette alone (no disk), and refuse oversized input before auditing.
import { describe, it, expect } from "vitest";
import { handleRequest, MAX_BODY_BYTES, MAX_COLORS } from "../src/remote.js";
import pkg from "../package.json" with { type: "json" };

const BASE = "https://audit.example/mcp";
const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };

const read = async (res: Response): Promise<any> => res.json();

function rpc(method: string, params: unknown, id = 1) {
  return handleRequest(
    new Request(BASE, { method: "POST", headers: HEADERS, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) })
  );
}

describe("remote MCP endpoint", () => {
  it("initializes without a session and reports the package version", async () => {
    const res = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("mcp-session-id")).toBeNull();
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await read(res);
    expect(body.result.serverInfo).toEqual({ name: "chart-color-audit", version: pkg.version });
    expect(body.result.instructions).toMatch(/audit_palette/);
    expect(body.result.instructions).not.toMatch(/audit_tokens/);
  });

  it("lists audit_palette alone, titled and read-only", async () => {
    const body = await await read(await rpc("tools/list", {}));
    const tools = body.result.tools;
    expect(tools.map((t: { name: string }) => t.name)).toEqual(["audit_palette"]);
    expect(tools[0].title).toBeTruthy();
    expect(tools[0].annotations.readOnlyHint).toBe(true);
    expect(tools[0].annotations.destructiveHint).toBe(false);
  });

  it("returns the engine's verdict", async () => {
    const ok = await await read(await rpc("tools/call", { name: "audit_palette", arguments: { colors: ["#2456A4", "#B03A2E"], background: "#fff" } }));
    expect(ok.result.structuredContent.verdict).toBe("pass");
    const bad = await await read(await rpc("tools/call", { name: "audit_palette", arguments: { colors: ["#ff0000", "#ff0000"], background: "#fff" } }));
    expect(bad.result.structuredContent.verdict).toBe("fail");
  });

  it("refuses more colors than the cap", async () => {
    const colors = Array.from({ length: MAX_COLORS + 1 }, (_, i) => `hsl(${i * 5} 70% 50%)`);
    const body = await await read(await rpc("tools/call", { name: "audit_palette", arguments: { colors, background: "#fff" } }));
    const refused = body.error !== undefined || body.result?.isError === true;
    expect(refused).toBe(true);
  });

  it("refuses an oversized body before parsing it", async () => {
    const res = await handleRequest(
      new Request(BASE, { method: "POST", headers: HEADERS, body: JSON.stringify({ pad: "x".repeat(MAX_BODY_BYTES) }) })
    );
    expect(res.status).toBe(413);
  });

  it("answers GET on /mcp with 405 and describes itself at /", async () => {
    expect((await handleRequest(new Request(BASE))).status).toBe(405);
    const root = await await read(await handleRequest(new Request("https://audit.example/")));
    expect(root.mcp).toBe(BASE);
    expect(root.tools).toEqual(["audit_palette"]);
  });

  it("answers a CORS preflight", async () => {
    const res = await handleRequest(new Request(BASE, { method: "OPTIONS" }));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toMatch(/POST/);
  });
});
