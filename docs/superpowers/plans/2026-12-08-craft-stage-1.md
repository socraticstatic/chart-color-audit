# Craft pass, Stage 1 (0.4.1): no wrong answers. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship 0.4.1: the four confirmed defects fixed, the math pinned to its primary sources, Dependabot on.

**Architecture:** The regex CSS reader becomes a small character scanner that knows strings, comments, nesting and at-rules, and records lines. Config resolution prefers a configured token over a same-named CSS color. New test files pin OKLab, WCAG and Machado to their sources and check invariants over seeded random colors. No engine number changes.

**Tech Stack:** TypeScript (strict), tsup, vitest 4, culori 4. Node 18+ at runtime.

**Spec:** `docs/superpowers/specs/2026-12-08-craft-pass-design.md` (Stage 1)

## Global Constraints

- Runtime dependencies: culori only. No new devDependencies either; the random tests use a seeded generator written in the test.
- No default floor changes. No change to any number the engine computes.
- Public signatures stay: `parseCssVars(css, selector?)`, `auditConfigFile(configPath, mode?)`, `resolveConfig(config, baseDir)`. New parameters and fields are optional.
- No em dashes in code, comments, docs or commit messages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `claude/craft-0.4.1`; land through a PR whose CI is green.

## Review Focus

1. A value holding `;`, `{` or `}` inside a string or `url()` (data-URI SVGs in token files): the reader must not lose the declarations after it. Pinned in Task 1.
2. A comment holding a brace: `/* } */` must not close a block. Pinned in Task 1.
3. CSS nesting (`:root { &.dark { --a: ... } }`): the nested value must not override `:root`. Pinned in Task 1.
4. CRLF files: line numbers must match LF files. Pinned in Task 1.
5. A themed config whose themes read the same CSS file: a skipped block is noted once, not once per theme. Pinned in Task 2.

---

### Task 1: A CSS reader that knows strings, comments, nesting and at-rules

**Files:**
- Modify: `src/parsers/css.ts` (replace the body of `parseCssVars`; add `readCssVars`)
- Modify: `src/index.ts` (export `readCssVars`, `type CssVarRead`)
- Test: `test/css-reader.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface CssVarRead {
    /** Variable name to raw declared value, the last declaration winning. */
    vars: CssVars;
    /** Variable name to the 1-based line of the declaration that won. */
    lines: Record<string, number>;
    /** Blocks for the selector that were not read because a conditional at-rule encloses them. */
    skipped: { atRule: string; line: number }[];
  }
  export function readCssVars(css: string, selector?: string): CssVarRead; // selector default ":root"
  export function parseCssVars(css: string, selector?: string): CssVars;   // = readCssVars(...).vars
  ```

- [ ] **Step 1: Write the failing tests** in `test/css-reader.test.ts`:

```ts
it("skips a :root inside @media and says where", () => {
  const r = readCssVars(":root { --bg: #ffffff; }\n@media (prefers-color-scheme: dark) {\n  :root { --bg: #0b0b0b; }\n}");
  expect(r.vars["--bg"]).toBe("#ffffff");
  expect(r.skipped).toEqual([{ atRule: "@media (prefers-color-scheme: dark)", line: 3 }]);
});
it("skips @supports and @container the same way", () => {
  const r = readCssVars("@supports (color: oklch(0 0 0)) { :root { --a: #111; } }\n@container (min-width: 1px) { :root { --a: #222; } }");
  expect(r.vars["--a"]).toBeUndefined();
  expect(r.skipped.map((s) => s.atRule)).toEqual(["@supports (color: oklch(0 0 0))", "@container (min-width: 1px)"]);
});
it("reads through @layer", () => {
  const r = readCssVars("@layer base { :root { --a: #111; } }");
  expect(r.vars["--a"]).toBe("#111");
  expect(r.skipped).toEqual([]);
});
it("a nested rule inside :root does not override it", () => {
  expect(readCssVars(":root { --a: #fff; &.dark { --a: #000; } .x { --a: #222 } }").vars["--a"]).toBe("#fff");
});
it("strings, url() and comments holding braces or semicolons do not desync it", () => {
  const r = readCssVars(':root {\n  --font: "a;b{c}";\n  --img: url("data:image/svg+xml;utf8,<svg>{}</svg>");\n  /* } stray { */\n  --a: #123456;\n}');
  expect(r.vars["--font"]).toBe('"a;b{c}"');
  expect(r.vars["--a"]).toBe("#123456");
});
it("records the winning declaration's line, LF and CRLF alike", () => {
  const lf = ":root {\n  --a: #111;\n}\n:root { --a: #222; }";
  expect(readCssVars(lf).lines["--a"]).toBe(4);
  expect(readCssVars(lf.replace(/\n/g, "\r\n")).lines["--a"]).toBe(4);
});
it("matches a selector in a list split across lines", () => {
  expect(readCssVars(":root,\n.light {\n  --a: #111 }", ".light").vars["--a"]).toBe("#111");
});
```

- [ ] **Step 2: Run** `npx vitest run test/css-reader.test.ts`. Expected: FAIL, `readCssVars` is not exported.

- [ ] **Step 3: Implement `readCssVars` in `src/parsers/css.ts`; make `parseCssVars` return its `vars`.**

One pass over the characters. Skip `/* ... */` and quoted strings (with backslash escapes) when looking for structure, and track parenthesis depth. At depth 0, `{` opens a frame whose prelude is the text since the last `;`, `{` or `}` (comments removed, whitespace collapsed, trimmed), and `}` closes it. A frame whose prelude starts with `@` is an at-rule; its name is the word after `@`. Read declarations only in a frame whose comma-split, whitespace-collapsed selector list contains `selector`, whose enclosing frames are all `@layer`, and which is not nested in another rule. Such a frame under any other at-rule is recorded in `skipped` with the outermost non-layer at-rule's prelude and the frame's line, and its declarations are not read. A declaration ends at `;` (outside strings and parentheses) or at the frame's `}`; `--name: value` is kept with `!important` stripped and the value trimmed. A line is 1 plus the number of `\n` before the declaration's name.

- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass, including the existing `parsers.test.ts` and `fixes.test.ts`.

- [ ] **Step 5: Commit** `fix: the CSS reader skips conditional blocks and survives strings, comments and nesting`.

### Task 2: Say what was skipped, once

**Files:**
- Modify: `src/config.ts` (`ResolvedConfig.notes`; `resolveConfig` fills it)
- Modify: `src/run.ts` (`auditConfigFile` takes `onNote`)
- Modify: `src/cli.ts` (prints notes to stderr)
- Test: `test/notes.test.ts`

**Interfaces:**
- Consumes: `readCssVars` (Task 1).
- Produces: `ResolvedConfig.notes?: string[]`; `auditConfigFile(configPath: string, mode?: FloorsMode, onNote?: (note: string) => void)`.
- Note text, exact: `` `${tokens}:${line}: a ${sel} block inside ${atRule} was not read. Conditional blocks are skipped.` `` where `sel` is `:root` or the configured selector.

- [ ] **Step 1: Write the failing tests:**

```ts
it("a skipped dark-mode block is noted, and the light value is audited", () => {
  // tokens.css: ":root { --bg: #ffffff; --c1: #1f4e8c; --c2: #b03a2e; }\n@media (prefers-color-scheme: dark) { :root { --bg: #0b0b0b; } }"
  const notes: string[] = [];
  const r = auditConfigFile(configPath, undefined, (n) => notes.push(n));
  expect((r as AuditResult).background.hex).toBe("#ffffff");
  expect(notes).toEqual(["tokens.css:2: a :root block inside @media (prefers-color-scheme: dark) was not read. Conditional blocks are skipped."]);
});
it("a themed config notes each skipped block once, not once per theme", () => {
  // same tokens.css; config adds "themes": { "a": {}, "b": {} }
  const notes: string[] = [];
  auditConfigFile(themedPath, undefined, (n) => notes.push(n));
  expect(notes).toHaveLength(1);
});
```

- [ ] **Step 2: Run** `npx vitest run test/notes.test.ts`. Expected: FAIL, `notes` is empty (Task 1 already makes the background read `#ffffff`).

- [ ] **Step 3: Implement.** `resolveConfig` uses `readCssVars` for `:root` and the selector, building `notes` from both `skipped` lists. `auditConfigFile` calls `onNote` for each distinct note across themes, in order. `cli.ts` passes `(n) => process.stderr.write(`note: ${n}\n`)`. JSON on stdout is unchanged.

- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass.

- [ ] **Step 5: Commit** `feat: name each conditional block the audit skipped`.

### Task 3: A configured token beats a CSS color of the same name

**Files:**
- Modify: `src/config.ts` (`resolve` inside `resolveConfig`)
- Test: `test/config-precedence.test.ts`

**Interfaces:** none new.

- [ ] **Step 1: Write the failing tests:**

```ts
it("a token path that is also a color name resolves to the token", () => {
  // tokens.json: {"tan":{"$type":"color","$value":"#000000"}}; categorical ["tan"]
  expect(loadConfig(p).colors).toEqual(["#000000"]);
});
it("a color name the tokens file does not hold stays a literal", () => {
  // tokens.json without "tan"; categorical ["tan"]
  expect(loadConfig(p).colors).toEqual(["tan"]);
});
it("with no tokens file a color name is a literal", () => {
  expect(loadConfig(p).colors).toEqual(["tan"]);
});
```

- [ ] **Step 2: Run** `npx vitest run test/config-precedence.test.ts`. Expected: the first FAILS with `["tan"]`.

- [ ] **Step 3: Implement:** in `resolve`, look the reference up in `tokenColors` before trying it as a literal.

- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass.

- [ ] **Step 5: Commit** `fix: a configured token wins over a CSS color of the same name`.

### Task 4: Pin the math to its sources, and check it against itself

**Files:**
- Test: `test/truth.test.ts` (new)
- Modify: `test/cvd.test.ts` (direct table equality; source notes)

**Interfaces:** consumes the existing exports only.

- [ ] **Step 1: Write the tests** (they should pass on arrival; a failure here is a finding, to be stopped on and reported):

`test/truth.test.ts`:
- `OKLab matches Ottosson's reference table` (bottosson.github.io/posts/oklab, "Table of example XYZ and Oklab pairs", rounded to three decimals): `converter("oklab")` from culori on `{ mode: "xyz65", x, y, z }`, every coordinate within `6e-4` of:
  `[0.950, 1.000, 1.089] -> [1.000, 0.000, 0.000]`, `[1, 0, 0] -> [0.450, 1.236, -0.019]`, `[0, 1, 0] -> [0.922, -0.671, 0.263]`, `[0, 0, 1] -> [0.153, -1.415, -0.449]`.
- `the engine's white is OKLab white`: `parseColor("#ffffff")!.oklab` within `6e-4` of `{ l: 1, a: 0, b: 0 }`.
- `contrast follows WCAG 2.2's definition`: an independent implementation in the test, from the spec text (linearize with the 0.04045 threshold, `0.2126 R + 0.7152 G + 0.0722 B`, `(L1 + 0.05) / (L2 + 0.05)`), equal to `contrastRatio` to 10 digits on 2,000 seeded random pairs; `contrastRatio` of a color with itself is 1.
- `invariants over 2,000 seeded random colors` (mulberry32, seed `0xc0ffee`, written in the test): contrast symmetric and within `[1, 21]`; `deltaE` symmetric, 0 on identity, and obeying the triangle inequality within `1e-9`; every `simulate` channel within `[0, 1]` for all five modes; a gray's grayscale is itself (same hex); `compositeOver` leaves an opaque color unchanged; reversing a 6-color palette leaves every `perVision[].minDeltaE` and the verdict unchanged.
- `JSON writes null where the API has Infinity`: `JSON.parse(JSON.stringify(audit({ colors: ["#000"], background: "#fff" })))` has `perVision[0].minDeltaE === null` and `pairContrast.min === null`, while the API values are `Infinity`.

`test/cvd.test.ts`: add `expect([...DEUTAN_1]).toEqual([...PUBLISHED.deutan])`, and the same for protan and tritan. Add to the header comment: the authors' errata page says the Table 1 matrices are correct (the typo was in Eqs. 17 and 18 only); Eq. 8 builds the matrices by projecting the spectral power of the display primaries, which is linear in light, so the matrices act on linear RGB. The paper does not say "linear" in words.

- [ ] **Step 2: Run** `npx vitest run test/truth.test.ts test/cvd.test.ts`. Expected: PASS. If anything fails, stop and report it.

- [ ] **Step 3: Commit** `test: pin OKLab, WCAG contrast and the Machado table to their sources; invariants on random colors`.

### Task 5: Docs that cannot point nowhere

**Files:**
- Create: `src/help.ts` (`export const HELP`, moved from `cli.ts` unchanged)
- Modify: `src/cli.ts` (import `HELP`)
- Modify: `README.md` (section 4 anchor; JSON null sentence; conditional blocks sentence)
- Modify: `docs/POSTMORTEM.md` (`../README.md#mcp-server` to `../README.md#4--wire-it-into-an-agent-mcp`)
- Test: `test/docs.test.ts`

**Interfaces:**
- Produces: `githubSlug(heading: string): string` inside the test file: lowercase, drop every character that is not a letter, digit, space, hyphen or underscore, each space to `-`; a repeated slug gets `-1`, `-2`.

- [ ] **Step 1: Write the failing tests:**

```ts
it("githubSlug matches GitHub's rendered anchors", () => {
  // From GitHub's own rendering of this README, 2026-12-08.
  expect(githubSlug("Four ways in. Pick yours.")).toBe("four-ways-in-pick-yours");
  expect(githubSlug("1 · Try a palette (nothing to install)")).toBe("1--try-a-palette-nothing-to-install");
  expect(githubSlug("4 · Wire it into an agent (MCP)")).toBe("4--wire-it-into-an-agent-mcp");
});
it("every in-repo anchor in README.md, CHANGELOG.md and docs/*.md resolves", () => {
  // links of the form ](#a) and ](relative.md#a); expect the list of broken ones toEqual([])
});
it("--help and the README's flag table name the same flags", () => {
  // every --flag in HELP's OPTIONS block, and every --flag in the README CLI table's first column, as equal sets
});
```

- [ ] **Step 2: Run** `npx vitest run test/docs.test.ts`. Expected: the anchor test FAILS, naming `#4--wire-it-into-an-agent` and `../README.md#mcp-server`.

- [ ] **Step 3: Fix the two links.** Then in README.md:
  - Under the CLI table's `--json` row's section ("Reading the output"), add: "With one color there is no pair to measure: the API returns `Infinity` for `minDeltaE` and `pairContrast.min`, and JSON, which cannot carry Infinity, writes `null`."
  - In the config comment for `"selector"`, add: "Blocks inside `@media`, `@supports` or `@container` are not read; the CLI names each one it skips."

- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass.

- [ ] **Step 5: Commit** `docs: fix two dead anchors, state the JSON null, and test every anchor and flag`.

### Task 6: Dependabot

**Files:**
- Create: `.github/dependabot.yml`: ecosystems `npm` (directory `/`) and `github-actions` (directory `/`), weekly, minor and patch updates grouped per ecosystem.

- [ ] **Step 1:** Write the file and parse it with a real YAML parser on the machine (record which); it must load as an object with `version: 2` and two `updates` entries.
- [ ] **Step 2: Commit** `ci: Dependabot for npm and actions, as the maintenance policy says`.
- [ ] **Step 3 (after merge):** turn on alerts: `gh api -X PUT repos/socraticstatic/chart-color-audit/vulnerability-alerts`; confirm with `gh api repos/socraticstatic/chart-color-audit/vulnerability-alerts` (204).

### Task 7: Release 0.4.1 and watch it land

**Files:**
- Modify: `package.json`, `package-lock.json` (root `version` fields), `server.json` (both `version`s), `action.yml` (`inputs.version.default`), `README.md` (`@v0.4.0` to `@v0.4.1`), `CHANGELOG.md` (a `## 0.4.1` entry listing Tasks 1 to 5 as Fixed and Added).

- [ ] **Step 1: Bump** to `0.4.1` in every file above.
- [ ] **Step 2: Gate:** `npm run check:sync`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:mcp`, each exit 0, each run to a log file with its exit code echoed.
- [ ] **Step 3: The built CLI on the four defects:** in a scratch folder, `node dist/cli.js --json` on the `@media` fixture prints background `#ffffff` and a `note:` on stderr; the `tan` token config prints `#000000`.
- [ ] **Step 4: Commit** `release 0.4.1: the audit reads only the CSS that applies, and its sources are pinned`; push `claude/craft-0.4.1`; open the PR as a draft, mark ready once CI is green; merge.
- [ ] **Step 5: Release:** `gh workflow run release.yml --ref main`; watch both jobs to success.
- [ ] **Step 6: Watch it land:** `npm view chart-color-audit version` is `0.4.1`; in an empty folder `npx -y chart-color-audit@0.4.1` repeats Step 3's two checks and the README's first command; `npx -y chart-color-audit@0.4.1 mcp` answers `initialize` as 0.4.1 and an `audit_palette` call returns `isError: false`; the MCP Registry lists 0.4.1 as latest; the GitHub release `v0.4.1` exists.
- [ ] **Step 7:** Task 6 Step 3. Then `git checkout main && git pull`.
