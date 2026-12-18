// The research docs quote script output. This reruns each script and fails
// when its output no longer appears, verbatim, in the doc that quotes it,
// so no number in docs/research can drift from what the code produces.
// Run after `npm run build`.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const CHECKS = [
  { script: "scripts/unit-conversion.mjs", args: [], doc: "docs/research/floors.md" },
  { script: "scripts/szafir-corpus.mjs", args: ["5000"], doc: "docs/research/szafir-corpus.md" },
];

const norm = (s) => s.replace(/\r\n/g, "\n").trim();
let failed = 0;
for (const { script, args, doc } of CHECKS) {
  const out = norm(execFileSync(process.execPath, [script, ...args], { encoding: "utf8", maxBuffer: 1 << 24 }));
  const ok = norm(readFileSync(doc, "utf8")).includes(out);
  console.log(`${ok ? "ok  " : "FAIL"} ${script} ${args.join(" ")} -> ${doc}`);
  if (!ok) {
    failed++;
    console.log(out);
  }
}
process.exit(failed ? 1 : 0);
