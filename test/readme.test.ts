// Every README command that shows its output is run, and the output it shows
// must match what the CLI prints today. A line of "..." stands for any lines.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { runCli, type CliIo } from "../src/cli-run.js";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** Each `npx chart-color-audit --colors ...` command and the next plain code block before the next heading. */
function examples(): { command: string; shown: string[] }[] {
  const out: { command: string; shown: string[] }[] = [];
  const re = /```bash\n(npx chart-color-audit --colors [^\n]+)\n```([\s\S]*?)(?=\n#{2,} |$)/g;
  for (const m of readme.matchAll(re)) {
    const block = /\n```\n([\s\S]*?)\n```/.exec(m[2]!);
    if (block) out.push({ command: m[1]!, shown: block[1]!.split("\n") });
  }
  return out;
}

/** Shell words: double quotes group, nothing else is special in these commands. */
const words = (cmd: string) => [...cmd.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);

describe("README examples", () => {
  const all = examples();
  it("finds the examples", () => {
    expect(all.length).toBeGreaterThanOrEqual(2);
  });
  for (const { command, shown } of all) {
    it(command.slice(0, 70), async () => {
      const printed: string[] = [];
      const io: CliIo = { stdout: (s) => void printed.push(s), stderr: () => {}, isTTY: false, env: {}, cwd: process.cwd() };
      await runCli(words(command).slice(2), io);
      const lines = printed.join("").split("\n").map((l) => l.trimEnd());
      let at = 0;
      let skipping = false;
      for (const want of shown.map((l) => l.trimEnd())) {
        if (want.trim() === "...") { skipping = true; continue; }
        if (skipping) {
          const found = lines.indexOf(want, at);
          expect(found, `README shows "${want}"`).toBeGreaterThanOrEqual(0);
          at = found + 1;
          skipping = false;
        } else {
          // Leading blank lines in the sample may match the CLI's own.
          while (at < lines.length && want !== "" && lines[at] === "") at++;
          expect(lines[at], `README shows "${want}"`).toBe(want);
          at++;
        }
      }
    });
  }
});
