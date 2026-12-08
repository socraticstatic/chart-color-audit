# chart-color-audit: the craft pass

2026-12-08 · design, approved ("You decide", Micah, 2026-12-08)

## Intent

Micah, 2026-12-08: "Improve quality, professionalism, exquisiteness,
craftsmanship." The package is a portfolio piece first (his ruling,
2026-08-06) and the one thing he gives away (2026-12-03). The test of this
pass: a stranger who reads the code, the README, a CLI run, an MCP answer or
a CI summary finds nothing half-made, and every number the tool prints has
been checked against an independent source.

## Goals

1. No wrong answers, including the quiet ones.
2. The math checked against primary sources, not against itself.
3. All four faces (API, CLI, CI gate, MCP) finished to the same standard.
4. A README that cannot drift from what the tool does.
5. A 1.0 with a stated contract.

## Non-goals

- Reach: stars, posts, directory listings. Not this pass.
- The paid tier. The 08-06 demand gate stands.
- Palette generation. That is the Chart System's job.

## Anti-goals

- A second runtime dependency. The install stays two packages.
- A number in the README that CI did not produce.
- A minor release that turns someone's green build red. Default floors move
  only in a major version, as the README promises.

## Constraints

- Node 18+ at runtime; CI on three OSes and Node 20, 22, 24.
- Releases through `release.yml` (npm trusted publishing, then the MCP
  Registry). Nothing published by hand.
- conscious-shell's `/brown-bag/color` vendors the 0.4.0 engine
  (`src/lib/color/`, pinned by `tests/brown-bag-engine.test.ts`). It is
  recopied once, at 1.0, unless a stage changes a number the lesson shows.
- No subagents.

## Approaches

- **A. Staged releases (chosen; Helen's call, Micah handed over the how).**
  0.4.1 fixes the wrong answers, 0.5 finishes the faces, 0.6 adds the
  deeper math, 1.0 freezes the contract. Each ships verified on its own.
  Cost: four release cycles.
- **B. One 1.0 on a branch.** One moment, one recopy. Rejected: the silent
  wrong answers stay live for weeks, and one very large PR resists real
  review.
- **C. Rebuild on a CSS parser library with plugins.** Rejected: breaks the
  two-package install and revives the 08-06 cut list.

## Stage 1 · 0.4.1 · no wrong answers

Four defects, confirmed on the published 0.4.0:

1. **`@media` blocks leak.** `:root` inside
   `@media (prefers-color-scheme: dark)` overrides the light `:root`; a light
   palette was audited on `#0b0b0b`. Fix: replace the regex with a small
   brace-depth reader (no dependency). Blocks inside conditional at-rules
   (`@media`, `@supports`, `@container`) are skipped, and the report says how
   many were skipped. `@layer` is transparent. The reader records each
   declaration's line, which Stage 2's annotations need.
2. **Token paths that are color names.** A token path `tan` resolves to the
   CSS named color. Fix: when a tokens file is configured and holds that
   path, the token wins. A literal can always be written as a hex.
3. **`null` in the JSON.** With fewer than two colors the API returns
   `Infinity` for `minDeltaE` and `pairContrast.min`, which is a number, so
   the types are right. JSON cannot carry Infinity and writes `null`, and
   nothing says so. Fix: the README states it now; 0.5's output schema
   declares it. The API does not change.
4. **The README's own link to section 4 is dead** (the heading's "(MCP)"
   changes its anchor), as is the POSTMORTEM's `#mcp-server`. Fix: correct
   both, and a test that every in-repo anchor in the Markdown resolves.

Truth checks, each pinned in the suite with its citation:

- Machado 2009: re-read the paper and its errata for whether the matrices
  apply to linear or gamma-encoded RGB, and whether the errata touch the
  severity-1.0 table. Pin what the paper says.
- OKLab: pin conversions against Ottosson's published reference values.
- WCAG contrast: pin reference pairs computed from the spec's own formula.
- Property tests over random colors: contrast symmetric and within 1..21;
  ΔE symmetric and zero on identity; compositing an opaque color changes
  nothing.

Housekeeping: Dependabot alerts and updates on (the 08-06 policy says so);
a test that holds `--help` to the README's flag table.

## Stage 2 · 0.5 · every face finished

- **Config:** a theme can name a media query (`"media":
  "(prefers-color-scheme: dark)"`) and is read on top of `:root`. A JSON
  Schema ships in the package so editors can complete and check
  `chartaudit.config.json`.
- **CLI:** truecolor swatches beside every slot and pair, plain text when
  `NO_COLOR` is set or output is not a terminal. `--format
  text|json|markdown|sarif` (`--json` stays). `init` reads a CSS or tokens
  file, proposes a config from chart-like variables, prints it, and writes
  it only with `--write`.
- **MCP:** `audit_palette` accepts semantic roles, text roles and floors.
  Results come back as structured content with an output schema, plus the
  same human report the CLI prints. Bad input returns `isError` with the
  message.
- **Action:** one run, not two. Each annotation names the file and line of
  the failing token. The summary adds semantic, text and series-to-series
  sections. An optional SARIF upload (check GitHub's current requirements
  before building it).
- **API:** JSDoc on every exported field.

## Stage 3 · 0.6 · deeper math

- **Milder colorblindness.** Measure, across a palette corpus, whether
  severity 1.0 is always the worst case among the authors' 0.1 to 1.0
  matrices. If it is, report the milder forms as information only. If it is
  not, the verdict should take the worst case, which changes results and
  waits for 1.0.
- **Tritan.** The Colour library documents Machado's tritan model as an
  approximation. Research the alternatives from primary sources; adopt one
  only if it is pinned, and only at 1.0, since it changes numbers.
- **Ramps.** New `sequential` and `diverging` keys. Sequential: lightness
  monotonic, each step separated under every simulation. Diverging: both arms
  monotonic toward the midpoint, and the arms distinct under CVD. New keys,
  new floors, so no existing build changes.
- **Suggested fixes (in; Helen's call on Micah's "You decide", 2026-12-08).**
  For each failing slot, the
  nearest OKLCH lightness change that clears every floor without creating a
  new failure, printed as a hex to try. Not a palette generator.

## Stage 4 · 1.0 · the contract

- A contract section: result shape, exit codes, config schema, floors,
  semver rules.
- README commands executed in CI and their printed output compared; the
  lead image (Tableau 10 under deuteranopia) drawn by the engine.
- SECURITY.md, CONTRIBUTING.md, issue templates.
- Engine recopied into `/brown-bag/color`, its pin test updated, deployed.

## Done means, per stage

Typecheck, tests and build green across the CI matrix; the packed tarball
installed in a clean folder; every README command run verbatim; an MCP round
trip from the published package; the CI job that runs the Action green, and
the npm version the Action pins resolving. Watched landing, not assumed.

## Left to the builder

Names of internal functions, test layout, the shape of the corpus.

## Micah's

1. Any public step beyond the release itself (Marketplace listing, a post)
   waits for his go.
