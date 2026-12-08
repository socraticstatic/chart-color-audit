# Craft pass, Stage 2 (0.5.0): every face finished. Implementation plan

> Executed inline (superpowers:executing-plans), TDD per task.

**Goal:** 0.5.0: findings a machine can locate, reports in every format CI and editors read, a fuller MCP face, a one-run Action, a config schema, `init`.

**Spec:** `docs/superpowers/specs/2026-12-08-craft-pass-design.md` (Stage 2)

## Global Constraints

- Runtime dependencies: culori only. No default floor changes; no engine number changes.
- Existing contracts hold: `failures: string[]` keeps its text; `--json` keeps its shape (new fields only); MCP `content[0]` stays the JSON text (the MCP spec's back-compat rule for structured output).
- No em dashes in new code, comments, docs or commits. Commits end with the Co-Authored-By line.

## Review Focus

1. A finding on a literal color in the config (no tokens file): its location is the config line holding that literal.
2. A themed config: locations and annotations name the theme.
3. `--report markdown=<path>` and `--format text` in one run must both be complete.
4. Colors in the terminal never leak into a pipe, a file, or `NO_COLOR` runs.
5. `init` never overwrites an existing config.

---

### Task 1: Structured findings
`src/engine/audit.ts`: `AuditResult.findings: Finding[]`, one per entry of `failures`, same order, same `message`.
```ts
export type FindingCheck = "separation" | "contrast" | "pair-contrast" | "semantic" | "text";
export interface Finding { check: FindingCheck; message: string; slots: number[]; role?: string; vision?: VisionMode }
```
Tests: Tableau 10 on white: `findings.map(f => f.message)` equals `failures`; the deutan finding has `slots` = every slot in its failing pairs, sorted; a text finding carries `role`.

### Task 2: Where each reference lives, and media-query themes
`src/config.ts`: `ResolvedConfig.sources: Sources` where
```ts
export interface SourceLocation { file: string; line: number }
export interface Sources { colors: SourceLocation[]; background: SourceLocation; semantic: Record<string, SourceLocation>; text: Record<string, SourceLocation> }
```
A `--var` reference points at the tokens file line that declared it; anything else points at the line of the config file that holds the reference string. Paths are as written relative to the config's folder. A theme key `media` (string) reads `:root` blocks inside `@media <media>` on top of `:root` (and the theme's selector on top of that). `readCssVars(css, selector, { media })`.
`src/run.ts`: `auditConfigFile` attaches `sources` to each result (`AuditResult.sources?: Sources`).
Tests: a CSS var failing contrast locates `tokens.css:<line>`; a literal locates `chartaudit.config.json:<line>`; a `media` theme reads the dark value and its note goes away.

### Task 3: Renderers and the CLI's formats
`src/report/text.ts` (the current human report, plus truecolor swatches when enabled), `markdown.ts` (the Action summary, now with semantic, text and series-to-series sections), `github.ts` (`::error file=,line=,title=::` lines), `sarif.ts` (SARIF 2.1.0: one rule per `FindingCheck`, results with `physicalLocation` when sources exist, `partialFingerprints` omitted). Each takes `AuditResult | ThemedAuditResult`.
CLI: `--format text|json|markdown|sarif|github` (stdout; `--json` = `--format json`), repeatable `--report <format>=<path>` (`-` appends to stdout), `--color` / `--no-color`; color on only for a TTY with no `NO_COLOR`, or with `FORCE_COLOR`/`--color`.
Tests: renderer outputs for Tableau 10 (literals) and a token config (located); SARIF has `version: "2.1.0"`, `$schema`, rule ids, a `startLine`; text has no `\x1b` unless color is on.

### Task 4: `init`
`chart-color-audit init [--tokens <file>] [--write]`: reads the tokens file (default: the first that exists of `src/index.css`, `src/app/globals.css`, `app/globals.css`, `src/styles/globals.css`, `styles/globals.css`), proposes `categorical` from variables whose names hold `chart` and end in a number (in numeric order), `background` from the first of `--chart-bg`, `--background`, `--bg`; prints the config; `--write` writes `chartaudit.config.json` and refuses if it exists (exit 2).
Tests: a shadcn-style file yields `--chart-1..5` and `--background`; `--write` over an existing file exits 2 and leaves it unchanged.

### Task 5: Config JSON Schema
`chartaudit.schema.json` at the package root, in `files`. Draft 2020-12, `additionalProperties: false` except `$`-keys, every key and floor described. Test: the schema's property names equal `CONFIG_KEYS` plus `themes`; its floor names equal `FLOOR_KEYS`; every fixture config validates under a minimal in-test validator for the schema's own shape (types, enums, required, additionalProperties).

### Task 6: MCP
`audit_palette` adds `semantic_roles`, `text_roles`, `floors`. Both tools declare an `outputSchema` and return `structuredContent`; `content` = `[JSON text, the text report without color]`. Bad input returns `isError: true` with the message. Tests in `test/mcp.test.ts`.

### Task 7: The Action, one run
`action/run.sh` runs the CLI once with `--report json=$RESULT --report markdown=$GITHUB_STEP_SUMMARY --report github=-` (+ `--report sarif=<path>` when the new `sarif-file` input is set). `summary.mjs` keeps only `outputs`. README shows the upload-sarif step. CI's action job checks the SARIF file exists.

### Task 8: JSDoc, README, CHANGELOG, release 0.5.0
Every exported interface field documented. README: formats, `--report`, `init`, schema, `media` themes, MCP inputs. Bump everywhere, gates, PR, CI watched in the background, merge, release, clean-install checks.
