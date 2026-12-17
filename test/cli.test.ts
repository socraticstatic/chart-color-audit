import { describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, type CliIo } from "../src/cli-run.js";

function io(over: Partial<CliIo> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const base: CliIo = {
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    isTTY: false,
    env: {},
    cwd: process.cwd(),
  };
  return { io: { ...base, ...over }, out: () => out.join(""), err: () => err.join("") };
}
const FAILING = ["--colors", "#4E79A7,#F28E2B,#E15759,#76B7B2,#59A14F,#EDC948", "--bg", "#fff"];
const PASSING = ["--colors", "#2456A4,#B03A2E", "--bg", "#fff"];

describe("CLI formats", () => {
  it("text is the default and exits 1 on a failure", async () => {
    const t = io();
    expect(await runCli(FAILING, t.io)).toBe(1);
    expect(t.out()).toContain("FAIL:");
    expect(t.out()).not.toContain("\x1b");
  });
  it("--json is --format json", async () => {
    const a = io();
    const b = io();
    expect(await runCli([...PASSING, "--json"], a.io)).toBe(0);
    await runCli([...PASSING, "--format", "json"], b.io);
    expect(JSON.parse(a.out()).verdict).toBe("pass");
    expect(a.out()).toBe(b.out());
  });
  it("prints markdown, sarif and github", async () => {
    const m = io();
    await runCli([...FAILING, "--format", "markdown"], m.io);
    expect(m.out()).toContain("### Chart color audit: fail");
    const s = io();
    await runCli([...FAILING, "--format", "sarif"], s.io);
    expect(JSON.parse(s.out()).version).toBe("2.1.0");
    const g = io();
    await runCli([...FAILING, "--format", "github"], g.io);
    expect(g.out().startsWith("::error ")).toBe(true);
  });
  it("refuses an unknown format with exit 2", async () => {
    const t = io();
    expect(await runCli([...PASSING, "--format", "xml"], t.io)).toBe(2);
    expect(t.err()).toContain("--format must be one of text, json, markdown, sarif, github, svg");
  });
});

describe("CLI --report", () => {
  it("writes each report to its file; stdout gets only reports sent to -", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-cli-"));
    const t = io();
    const code = await runCli(
      [...FAILING, "--report", `json=${join(dir, "r.json")}`, "--report", `markdown=${join(dir, "r.md")}`, "--report", "github=-"],
      t.io
    );
    expect(code).toBe(1);
    expect(JSON.parse(readFileSync(join(dir, "r.json"), "utf8")).verdict).toBe("fail");
    expect(readFileSync(join(dir, "r.md"), "utf8")).toContain("### Chart color audit: fail");
    expect(t.out().split("\n")[0]).toMatch(/^::error /);
    expect(t.out()).not.toContain("chart-color-audit ·");
  });
  it("with --format as well, stdout gets that format too", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-cli-"));
    const t = io();
    await runCli([...PASSING, "--format", "text", "--report", `json=${join(dir, "r.json")}`], t.io);
    expect(t.out()).toContain("PASS: every floor clear.");
  });
  it("refuses a report with no path or an unknown format", async () => {
    for (const bad of ["json", "json=", "xml=out.xml"]) {
      const t = io();
      expect(await runCli([...PASSING, "--report", bad], t.io)).toBe(2);
      expect(t.err()).toContain("--report");
    }
  });
});

describe("CLI color", () => {
  const swatch = "\x1b[48;2;36;86;164m";
  it("is on for a TTY", async () => {
    const t = io({ isTTY: true });
    await runCli(PASSING, t.io);
    expect(t.out()).toContain(swatch);
  });
  it("NO_COLOR turns it off on a TTY", async () => {
    const t = io({ isTTY: true, env: { NO_COLOR: "1" } });
    await runCli(PASSING, t.io);
    expect(t.out()).not.toContain("\x1b");
  });
  it("FORCE_COLOR turns it on off a TTY", async () => {
    const t = io({ env: { FORCE_COLOR: "1" } });
    await runCli(PASSING, t.io);
    expect(t.out()).toContain(swatch);
  });
  it("--color and --no-color win over everything", async () => {
    const on = io({ env: { NO_COLOR: "1" } });
    await runCli([...PASSING, "--color"], on.io);
    expect(on.out()).toContain(swatch);
    const off = io({ isTTY: true, env: { FORCE_COLOR: "1" } });
    await runCli([...PASSING, "--no-color"], off.io);
    expect(off.out()).not.toContain("\x1b");
  });
  it("never colors a report written to a file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-cli-"));
    const t = io({ isTTY: true });
    await runCli([...PASSING, "--report", `text=${join(dir, "r.txt")}`], t.io);
    expect(readFileSync(join(dir, "r.txt"), "utf8")).not.toContain("\x1b");
  });
});

describe("CLI paths on GitHub Actions", () => {
  it("annotations are relative to GITHUB_WORKSPACE, not the working directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "chartaudit-ws-"));
    const sub = join(root, "packages", "ui");
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(sub, "t.css"), ":root {\n  --c1: #f28e2b;\n}\n");
    writeFileSync(join(sub, "c.json"), JSON.stringify({ tokens: "t.css", categorical: ["--c1"], background: "#fff" }));
    const t = io({ cwd: sub, env: { GITHUB_WORKSPACE: root } });
    await runCli(["--config", join(sub, "c.json"), "--format", "github"], t.io);
    expect(t.out()).toContain("::warning file=packages/ui/t.css,line=2,");
  });
});

describe("CLI config notes", () => {
  it("print to stderr as note:", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-cli-"));
    writeFileSync(join(dir, "t.css"), ":root { --c1: #2456a4; --c2: #b03a2e; }\n@media (prefers-color-scheme: dark) { :root { --c1: #fff; } }\n");
    writeFileSync(join(dir, "c.json"), JSON.stringify({ tokens: "t.css", categorical: ["--c1", "--c2"], background: "#fff" }));
    const t = io();
    await runCli(["--config", join(dir, "c.json")], t.io);
    expect(t.err()).toMatch(/^note: t\.css:2: /m);
  });
});
