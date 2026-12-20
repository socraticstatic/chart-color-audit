// chart-color-audit/mcp: the audit_palette tool other servers register. It
// must keep its name, annotations and schema on someone else's server, honor
// a color cap, and produce structured content its own output schema accepts.
import { describe, it, expect } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { AUDIT_PALETTE_INSTRUCTIONS, registerAuditPalette } from "../src/mcp-tool.js";

async function host(maxColors?: number) {
  const server = new McpServer({ name: "some-host", version: "9.9.9" }, { instructions: AUDIT_PALETTE_INSTRUCTIONS });
  server.registerTool("other_tool", { title: "Another tool", inputSchema: {} }, () => ({ content: [] }));
  registerAuditPalette(server, { maxColors });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientT);
  return client;
}

describe("chart-color-audit/mcp", () => {
  it("states SC 1.4.1 as WCAG does: 3:1 of lightness between series is a cue", () => {
    expect(AUDIT_PALETTE_INSTRUCTIONS).not.toContain("whatever the palette");
    expect(AUDIT_PALETTE_INSTRUCTIONS).toMatch(/SC 1\.4\.1 unless every pair of series has 3:1/);
  });

  it("adds audit_palette beside the host's own tools, titled and read-only", async () => {
    const client = await host();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["audit_palette", "other_tool"]);
    const t = tools.find((x) => x.name === "audit_palette")!;
    expect(t.title).toBeTruthy();
    expect(t.annotations?.readOnlyHint).toBe(true);
    expect(t.annotations?.destructiveHint).toBe(false);
    expect(t.annotations?.title).toBe(t.title);
  });

  it("returns structured content that passes the client's own schema check", async () => {
    const client = await host();
    const ok = await client.callTool({ name: "audit_palette", arguments: { colors: ["#2456A4", "#B03A2E"], background: "#fff" } });
    expect((ok.structuredContent as { verdict: string }).verdict).toBe("pass");
    const bad = await client.callTool({ name: "audit_palette", arguments: { colors: ["#ff0000", "#ff0000"], background: "#fff" } });
    expect((bad.structuredContent as { verdict: string }).verdict).toBe("fail");
  });

  it("refuses more colors than the host's cap", async () => {
    const client = await host(4);
    const colors = ["#000", "#333", "#666", "#999", "#ccc"];
    const r = await client.callTool({ name: "audit_palette", arguments: { colors, background: "#fff" } }).catch((e: Error) => ({ isError: true, e }));
    expect(r.isError).toBe(true);
  });

  it("instructions name the tool and the floors, and say nothing about tools the host may not have", () => {
    expect(AUDIT_PALETTE_INSTRUCTIONS).toMatch(/audit_palette/);
    expect(AUDIT_PALETTE_INSTRUCTIONS).toMatch(/3:1/);
    expect(AUDIT_PALETTE_INSTRUCTIONS).not.toMatch(/audit_tokens|does not generate/);
  });
});
