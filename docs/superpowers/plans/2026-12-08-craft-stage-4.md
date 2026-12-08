# Craft pass, Stage 4 (1.0.0): the contract. Implementation plan

**Goal:** Ship 1.0.0, the version a team can pin and trust. 1.0.0 brings:
- a written contract;
- README commands proven in CI;
- a lead image the engine draws;
- the project files a public package owes;
- the two result changes the spec deferred to a major version;
- the engine on conscious-shell's `/brown-bag/color`, brought up to date.

**Spec:** `docs/superpowers/specs/2026-12-08-craft-pass-design.md`, Stage 4, plus the Stage 3 items marked "waits for 1.0".

**Branch:** `claude/craft-1.0.0`, landed through a PR with green CI and released from main.

## Tasks

### Task 1: The verdict takes the worst severity
- **The change:** a CVD separation check fails when any of Machado's ten severities is below the floor, not only 1.0.
- **Finding:** check `separation`, the deficiency as `vision`, and a new optional `severity` field on the finding; the message names the severity.
- **Results:** `perVision` stays the dichromacy reading, and `severity` keeps its shape. The reports drop the "information only" line, because the finding now carries it.
- **Tests:**
  - the Stage 3 flip palette now fails, with the finding's message naming severity 0.8;
  - Tableau 10's finding count is unchanged;
  - severity-test expectations are updated.

### Task 2: Tritan, only if pinned
- **Try:** Brettel 1997 tritan, using the Viénot 1999 sRGB-to-LMS matrix and the LMS values at 485 nm and 660 nm, every constant copied from its primary table.
- **If any constant cannot be read from a primary source this session:** keep Machado. The README already says so, and `docs/research/tritan.md` gets the outcome.
- **If adopted:** the 1.0 tritan becomes Brettel, and the severity rows for tritan stay Machado's, as information only.

### Task 3: The contract
- **README section "Contract (1.0)":**
  - the result fields that are stable;
  - exit codes 0, 1 and 2;
  - the config schema file;
  - the floors per mode;
  - the semver rules: a patch fixes, a minor adds keys, fields, checks behind new keys, or formats; a major changes a default floor, a verdict, or removes anything.
- **Test:** every top-level `AuditResult` key named in the section exists in a real result, and the other way round.

### Task 4: README commands run in CI
- **Test:** `test/readme.test.ts` takes each `npx chart-color-audit ...` command in a bash block that a text block follows. It runs the command through `runCli` with color off and compares each shown line with the real output. A line of `...` skips any number of lines.
- **Fixes:** any drift found gets fixed in the README.

### Task 5: The lead image, drawn by the engine
- **Script:** `scripts/hero.mjs` writes `docs/hero.svg`, Tableau 10 as rendered and under deuteranopia. The colliding pair (slots 3 and 5) is marked, with the measured ΔE as text.
- **Test:** running the script reproduces the committed file byte for byte.
- **README:** shows the image under the title, with alt text.

### Task 6: Project files
- **Files:**
  - `SECURITY.md`: how to report, and which versions are supported (1.x);
  - `CONTRIBUTING.md`: setup, the gates, the rule that math changes cite a primary source and add a pin test, and no default floor changes outside a major;
  - `.github/ISSUE_TEMPLATE/` with a bug form, a "palette the audit got wrong" form and `config.yml`.
- **Package:** `package.json` `files` unchanged; these stay in the repository.

### Task 7: Release 1.0.0
- **Docs and version:** the CHANGELOG, with a "Changed (breaking)" list, then bump everywhere.
- **Ship:** gates, PR, CI watched in the background, merge, release, then clean-install checks: README commands verbatim, an MCP round trip, and the Action pin resolving.

### Task 8: conscious-shell `/brown-bag/color`
- **Copy:** recopy `src/engine/{audit,color,cvd}.ts` (and the new ramps and suggest modules if the page's imports need them) into `src/lib/color/`.
- **Pin test:** update `tests/brown-bag-engine.test.ts`.
- **Gates:** run the site's own gates.
- **Deploy:** by its deploy path (`npm run deploy` from a clean, fetched main, after checking other sessions), then load the page live.
