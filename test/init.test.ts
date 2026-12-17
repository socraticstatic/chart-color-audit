import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, type CliIo } from "../src/cli-run.js";
import { proposeConfig } from "../src/init.js";

const SHADCN = `@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222.2 84% 4.9%;
    --chart-10: 30 80% 55%;
    --chart-1: 12 76% 61%;
    --chart-2: 173 58% 39%;
    --chart-3: 197 37% 24%;
    --chart-4: 43 74% 66%;
    --chart-5: 27 87% 67%;
  }
  .dark { --background: 222.2 84% 4.9%; }
}
`;

function project() {
  const dir = mkdtempSync(join(tmpdir(), "chartaudit-init-"));
  mkdirSync(join(dir, "app"));
  writeFileSync(join(dir, "app", "globals.css"), SHADCN);
  return dir;
}
function io(cwd: string) {
  const out: string[] = [];
  const err: string[] = [];
  const v: CliIo = { stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), isTTY: false, env: {}, cwd };
  return { io: v, out: () => out.join(""), err: () => err.join("") };
}

describe("init", () => {
  it("proposes the chart variables in numeric order and the background", () => {
    const c = proposeConfig(SHADCN, "app/globals.css");
    expect(c.categorical).toEqual(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-10"]);
    expect(c.background).toBe("--background");
    expect(c.tokens).toBe("app/globals.css");
    expect(c.$schema).toMatch(/chartaudit\.schema\.json$/);
  });
  it("prefers --chart-bg over --background", () => {
    const c = proposeConfig(":root { --background: #fff; --chart-bg: #fafafa; --chart-1: #000; }", "t.css");
    expect(c.background).toBe("--chart-bg");
  });
  it("finds the first default tokens file and prints the config without writing", async () => {
    const dir = project();
    const t = io(dir);
    expect(await runCli(["init"], t.io)).toBe(0);
    expect(JSON.parse(t.out()).tokens).toBe("app/globals.css");
    expect(existsSync(join(dir, "chartaudit.config.json"))).toBe(false);
  });
  it("--write writes a config that audits", async () => {
    const dir = project();
    expect(await runCli(["init", "--write"], io(dir).io)).toBe(0);
    const written = join(dir, "chartaudit.config.json");
    expect(JSON.parse(readFileSync(written, "utf8")).categorical).toHaveLength(6);
    const audit = io(dir);
    const code = await runCli(["--config", written, "--json"], audit.io);
    expect([0, 1, 3]).toContain(code);
    expect(JSON.parse(audit.out()).colors).toHaveLength(6);
  });
  it("--write refuses to overwrite, exit 2, file unchanged", async () => {
    const dir = project();
    writeFileSync(join(dir, "chartaudit.config.json"), "{}\n");
    const t = io(dir);
    expect(await runCli(["init", "--write"], t.io)).toBe(2);
    expect(t.err()).toContain("already exists");
    expect(readFileSync(join(dir, "chartaudit.config.json"), "utf8")).toBe("{}\n");
  });
  it("--tokens names the file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-init-"));
    writeFileSync(join(dir, "brand.css"), ":root { --bg: #fff; --chart-1: #2456a4; }");
    const t = io(dir);
    expect(await runCli(["init", "--tokens", "brand.css"], t.io)).toBe(0);
    expect(JSON.parse(t.out())).toMatchObject({ tokens: "brand.css", background: "--bg", categorical: ["--chart-1"] });
  });
  it("says what it looked for when there is nothing to read", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chartaudit-init-"));
    const t = io(dir);
    expect(await runCli(["init"], t.io)).toBe(2);
    expect(t.err()).toContain("src/index.css");
    writeFileSync(join(dir, "plain.css"), ":root { --bg: #fff; }");
    const u = io(dir);
    expect(await runCli(["init", "--tokens", "plain.css"], u.io)).toBe(2);
    expect(u.err()).toContain('no variable with "chart" in its name');
  });
});
