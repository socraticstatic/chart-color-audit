// The MCP face, exercised in-process. The registry card and the server an
// agent connects to must tell the same story: same version, instructions that
// say what the tools are for, two read-only tools.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcpServer } from "../src/mcp.js";

const card = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));

async function connect() {
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer();
  await server.connect(serverT);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientT);
  return client;
}

describe("MCP server", () => {
  it("reports the card's version and tells agents what it is for", async () => {
    const client = await connect();
    expect(client.getServerVersion()?.version).toBe(card.version);
    expect(client.getInstructions()).toMatch(/colorblind|palette/i);
    expect(client.getInstructions()).toMatch(/audit_palette/);
  });

  it("exposes exactly two read-only tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["audit_palette", "audit_tokens"]);
    for (const t of tools) expect(t.annotations?.readOnlyHint, t.name).toBe(true);
    for (const t of tools) expect(t.annotations?.title, t.name).toBe(t.title);
  });

  it("audits a palette and returns the engine's verdict", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "audit_palette", arguments: { colors: ["#4E79A7", "#F28E2B", "#E15759"], background: "#fff" } });
    const [first] = r.content as Array<{ type: string; text: string }>;
    const parsed = JSON.parse(first?.text ?? "{}");
    expect(parsed.verdict).toBe("fail"); // the orange is 2.42:1 on white, and nothing says a label or an outline carries it
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0]).toMatch(/^contrast: slot 2 \(#f28e2b\) is 2\.42:1/);
  });
});

describe("MCP structured output", () => {
  const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];

  it("both tools declare an output schema", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    for (const t of tools) {
      expect(t.outputSchema?.type, t.name).toBe("object");
      expect(Object.keys(t.outputSchema?.properties ?? {}), t.name).toEqual(expect.arrayContaining(["verdict", "findings"]));
    }
  });

  it("returns structured content, the JSON text, and a plain text report", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "audit_palette", arguments: { colors: TABLEAU10, background: "#fff" } });
    const s = r.structuredContent as { verdict: string; findings: { check: string; slots: number[] }[] };
    expect(s.verdict).toBe("fail");
    expect(s.findings.some((f) => f.check === "contrast" && f.slots[0] === 5)).toBe(true);
    const [json, text] = r.content as Array<{ type: string; text: string }>;
    expect(JSON.parse(json!.text)).toEqual(s);
    expect(text!.text).toContain("FAIL:");
    expect(text!.text).not.toContain("\x1b");
  });

  it("a suggestion that is a note, with no hex, still validates", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "audit_palette", arguments: { colors: ["#EDC948", "#4E79A7"], background: "#fff" } });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { suggestions: { slot: number; to?: string; note?: string }[] };
    const yellow = s.suggestions.find((x) => x.slot === 0)!;
    expect(yellow.to).toBeUndefined();
    expect(yellow.note).toMatch(/label, an outline, or a dark stroke/);
  });

  it("a single color travels as null, not Infinity, and still validates", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "audit_palette", arguments: { colors: ["#000"], background: "#fff" } });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { perVision: { minDeltaE: number | null }[] };
    expect(s.perVision[0]!.minDeltaE).toBeNull();
  });

  it("audit_palette takes semantic roles, text roles and floors", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "audit_palette",
      arguments: {
        colors: ["#2456A4", "#B03A2E"],
        background: "#fff",
        semantic_roles: { positive: "#2456A4" },
        text_roles: { caption: "#999999" },
        floors: { minPairContrast: 3 },
      },
    });
    const s = r.structuredContent as { semantic: { status: string }[]; text: { pass: boolean }[]; floors: { minPairContrast: number }; findings: { check: string }[] };
    expect(s.semantic[0]!.status).toBe("collision");
    expect(s.text[0]!.pass).toBe(false);
    expect(s.floors.minPairContrast).toBe(3);
    expect(s.findings.map((f) => f.check)).toEqual(expect.arrayContaining(["semantic", "text"]));
  });

  it("audits a ramp with no categorical colors", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "audit_palette",
      arguments: { colors: [], background: "#fff", diverging: ["#b2182b", "#ef8a62", "#f7f7f7", "#91bfdb", "#2166ac"] },
    });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { ramps: { kind: string; arms: unknown[] }[] };
    expect(s.ramps[0]!.kind).toBe("diverging");
    expect(s.ramps[0]!.arms).toHaveLength(3);
  });

  it("bad input is a tool error with the message, not a crash", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "audit_palette", arguments: { colors: ["#zzz"], background: "#fff" } });
    expect(r.isError).toBe(true);
    expect((r.content as Array<{ text: string }>)[0]!.text).toContain('Cannot parse color 1: "#zzz"');
    const t = await client.callTool({ name: "audit_tokens", arguments: { config_path: "/no/such/chartaudit.config.json" } });
    expect(t.isError).toBe(true);
  });

  it("audit_tokens returns themes as structured content", async () => {
    const client = await connect();
    const path = new URL("./fixtures/themes-config.json", import.meta.url);
    const r = await client.callTool({ name: "audit_tokens", arguments: { config_path: fileURLToPath(path) } });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { verdict: string; themes: Record<string, { verdict: string; sources?: unknown }> };
    expect(Object.keys(s.themes)).toEqual(["light", "dark"]);
    expect(s.themes.light!.sources).toBeDefined();
  });
});

describe("server.json registry card", () => {
  it("carries a title and a website within the registry's limits", () => {
    expect(card.title.length).toBeGreaterThan(0);
    expect(card.title.length).toBeLessThanOrEqual(100);
    expect(card.description.length).toBeLessThanOrEqual(100);
    expect(card.websiteUrl).toMatch(/^https:\/\//);
  });
});
