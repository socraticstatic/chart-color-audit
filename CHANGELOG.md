# Changelog

## 3.2.1

Refactor only. Every verdict, number, message, report and MCP schema is
byte-identical to 3.2.0, checked against a 1,727-output corpus (290 audits
in every report format, CLI runs with exit codes, MCP replies).

- **The audit, split into named checks.** `audit.ts` runs the checks in a
  fixed order; each lives in `src/engine/checks/` (separation, contrast,
  semantic roles), with input validation in `validate.ts` and one pair-scan
  helper with one tie rule.
- **One list per enumeration.** Mark kinds, floor modes, gray policies,
  chart flags and floor names are defined once in `model.ts`, and the CLI,
  the config loader and the `audit_palette` schema read them.
- **An inherited property name is no longer a mode.** `mode: "toString"`
  slipped past validation and audited against empty floors; it is now the
  usual "Unknown mode" error.
- **`GrayInput` is exported.** `AuditInput.gray` used it, but a caller
  could not name it.
- **npm bin path.** `npm pkg fix` removed the leading `./` that npm flagged
  as invalid.

## 3.2.0

Say only what the research supports. No default verdict changes: every
3.1 result keeps its verdict and exit code. Sources for each change are in
[docs/research/floors.md](docs/research/floors.md).

- **Readings relabeled.** ΔE 2 is CSS Color 4's gamut-mapping JND, scaled
  from CIEDE2000, not a measured threshold for chart marks. The text report
  now reads "above the JND" and "well above the JND" where it said
  "distinguishable" and "clearly distinct". The JSON band keys are
  unchanged. The README no longer says ΔE 10 "survives a projector and a
  hallway glance", and strict mode's numbers are labeled design choices.
- **`byQuestion`.** The verdict per question: `normalVision`,
  `colorVision`, `contrast`, `grayscale`, `other`. The text and Markdown
  reports print it, so Okabe-Ito on white reads "color vision deficiency
  pass · contrast fail", not only "FAIL".
- **`discriminability`.** Szafir 2017's size-dependent model (Eq. 5 to 7
  for points, 14 to 16 for lines), pinned in `test/szafir.test.ts` and
  checked against the 2026 replication: the predicted share of viewers who
  see the closest pair differ, at the smallest and largest size the study
  tested. Advisory only; an `info` note when the share is under half even
  at the largest size.
- **SC 1.4.1 note.** When two series are under 3:1 against each other and
  nothing declared carries identity, an `info` finding (`use-of-color`)
  says hue alone tells them apart, which WCAG 2.2 SC 1.4.1 does not
  accept.
- **`chart.table`** (`--table`): the data is also in a table, so contrast
  under 3:1 warns on any mark, per SC 1.4.11's "available in another form".
  With `chart.adjacent` as well, pair contrast warns too: the pie note says
  values "presented in a conforming manner" mean the slices "would not be
  required for understanding". Strict mode still fails.
- **`chart.adjacent`** (`--adjacent`): series touch, as pie slices or
  unstroked stacks do, so every pair is held to 3:1, per SC 1.4.11's pie
  examples.
- The text report lists `info` notes. SARIF gains the rules
  `use-of-color` and `discriminability` at level `note`. GitHub annotations
  leave those two out, because they fire on most palettes and never change
  the verdict; the step summary carries them. Gamut notices are unchanged.
- `SZAFIR_POINT`, `SZAFIR_LINE`, `detectionShare` and
  `noticeableDifference` are exported. `scripts/szafir-corpus.mjs` measures
  what a Szafir gate would change; the run is in
  [docs/research/szafir-corpus.md](docs/research/szafir-corpus.md).
  `scripts/unit-conversion.mjs` produces every unit conversion floors.md
  cites, at four named reference colors, and `npm run check:research`
  (run in CI) fails when a quoted number no longer matches its script.

## 3.1.0

Claude can reach the audit without a local install, and every host gives
the same verdict.

- **`chart-color-audit/mcp`.** `registerAuditPalette(server, { maxColors })`
  adds the identical `audit_palette` tool (schema, wording, engine) to any
  MCP server, with `AUDIT_PALETTE_INSTRUCTIONS` for its instructions. The
  MCP SDK (1.24+) and zod (3.25 or 4) are optional peer dependencies; the
  CLI still bundles its own. The hosted Chart Color System endpoint,
  `https://chart-color-mcp.vercel.app/mcp`, adopts it.
- `audit_palette` declares its output as a passthrough object, so a result
  that carries `gray` and `chart` passes a client's schema check under any
  supported SDK and zod pairing, not only the bundled one.
- **Claude plugin** in `plugin/`: a `chart-palette-audit` skill that
  teaches Claude when to run the audit and how to read the verdict, plus
  the hosted endpoint. `.claude-plugin/marketplace.json` lists it, so
  `/plugin install chart-color-audit --marketplace socraticstatic/chart-color-audit` works.
- `docs/connector.md` (one tool definition, hosted use, directory
  submission) and `docs/privacy.md`. SECURITY.md now names 3.x as supported.

## 3.0.0

One default verdict goes back to what WCAG says. With no chart context,
contrast under 3:1 against the background is a hard failure again, as it
was in 1.x. 2.0 made it a warning, which let marks at 1.07:1 (near-white or
pure yellow on white) pass a CI build with exit `0`. The audit cannot see
the chart, so it now assumes what WCAG 2.2 SC 1.4.11 assumes: the mark is
required to understand the content. Everything else 2.0 changed stands.

### Migration

- A 2.x result that warned only for sub-3:1 contrast, with no `chart`
  given, now fails and exits `1`. If a label or an outline carries those
  series, say so: `chart: { labeled: true }` or `{ outlined: true }` in
  config, `--labeled` or `--outlined` on the CLI. The miss is then a
  warning, as in 2.x. Lines, points, unlabeled marks and strict mode fail,
  as before.
- Okabe–Ito, Tol muted, Tol vibrant and Observable 10 on white now fail on
  contrast alone with no chart context: their light members are under
  3:1. Their separation under every simulation still holds, and as labeled
  bars they warn.
- The Action moves to `@v3`. `@v2` stays on 2.x.

### Fixed

- Suggested fixes now cover slots that fail contrast in every case the
  audit calls a hard failure. The suggestion search kept its own copy of
  the contrast rule, which had drifted from the audit's; there is now one
  rule. Tableau 10's suggestions, applied together, clear every hard
  finding but the yellow, which gets a note to label or outline it.
- The MCP output schema required a hex on every suggestion. A suggestion
  that is a note (the yellow no hue-preserving color can fix) has none, so
  `audit_palette` returned a validation error for any palette that got
  one. The schema now matches the result.
- The README cited an "independent review" figure for the OKLab and
  CIEDE2000 ratio that no source or test produced. It is gone; the
  figure the test suite measures stays.

### Changed

- The types and floor presets moved out of `audit.ts` into `model.ts`.
  The public exports are unchanged.
- Developing the package needs Node 22 (vitest 5, tsup 9). The package
  still runs on Node 18, and CI runs the built package on Node 18 and 20.
- `@types/node` stays on 22, the oldest the test runner accepts.

## 2.0.0

Default verdicts change. A 1.x config that failed only because two series
were close in grayscale, or because a fill was under 3:1 with no chart
context, now warns and exits `0`. `--fail-on warn` exits `3`. Wide-gamut
inputs are gamut-mapped, and the gate uses the sRGB color.

### Migration

- `verdict` is `"pass"`, `"warn"`, or `"fail"`. Exit `0` on pass or on
  warnings only, `1` on a hard failure, `2` on bad input. `--fail-on warn`
  makes warnings exit `3`. The Action passes that flag when `fail-on-warn`
  is true.
- With no `chart` context, contrast below 3:1 on a categorical mark is a
  warning: bring the mark to 3:1, or add a label or an outline. Explicit
  `marks: "line"` or `"point"`, an unlabeled mark, and `mode: "strict"`
  still hard-fail at 3:1.
- Separation, contrast, and CVD simulation all use the gamut-mapped sRGB
  color. The specified wide-gamut distance is advisory and does not decide.
  An `oklch()` spelling of an in-gamut sRGB color is not an out-of-gamut
  finding, and a real wide-gamut note does not change the verdict.
- The vision mode `achromatopsia` is reported as `grayscale`.
  `simulate(color, "achromatopsia")` still works. Grayscale is photopic
  Rec. 709 luminance, not rod-monochromacy. Set `gray` to `strict` or
  `print` to hard-fail it, which is what 1.x did.
- `below-floor` is a band of its own. `COLLISION` is only ΔE below 1.
  A strict-mode ΔE of 9.9 is below the floor, not a collision.
- Numbers next to a floor gain a digit when rounding would cross it, so a
  failing 2.995 no longer prints as 3.00.
- `color(display-p3 …)` and out-of-gamut `oklch()` are mapped with CSS
  Color 4 (`oklch` chroma reduction). Separation, contrast, and CVD
  simulation all use that mapped sRGB color. The specified wide-gamut ΔE
  is reported beside it and does not decide. A gamut note is informational
  and does not change the verdict. An `oklch()` spelling of an in-gamut
  sRGB color is not flagged.
- Tritan's severity sweep is Machado 0.1–0.9. Brettel at 1.0 stays the
  dichromacy result. A jump of ΔE 2 or more between the two models is
  `modelBoundary` and is not a worse severity.
- `chart` (`marks`, `labeled`, `outlined`) relaxes 3:1 to a warning for a
  labeled or outlined bar or area, and warns when a line or point is under
  `minDeltaEThin`. SC 1.4.11's 3:1 floor applies where the mark itself is
  required to understand the content.
- Suggestions may change hue and chroma, skip `locked` slots, keep alpha,
  and will not hand two colliding slots the same hex.
- `minDeltaEGray`, `minDeltaEvsGrid`, `minLabelContrast`, and `minDeltaEThin`
  are floors. `grid`, `label`, `svg`, `scheme`, and Tailwind v4 `@theme`
  are config. `color-mix()` and `light-dark()` parse.
- Diverging ramps compare every cross-arm pair, and ramp lightness order is
  checked again under CVD (a failure) and grayscale (a warning, unless gray
  is strict).
- Reports add `warnings`, advisory APCA Lc, and advisory CIEDE2000. `svg`
  is a format: a strip of the palette under each simulation.

### Added

- A calibration suite of Okabe–Ito, Tol bright, Tol muted, ColorBrewer
  Dark2, Tableau 10, and Observable 10, with the verdict each one should
  get in default mode and as labeled fills.
- Reference checks of OKLab, Machado, and Brettel against implementations
  of the published equations, not only against this package's own tables.

## 1.0.0

The contract. From here, only a major version changes a default floor or a
default verdict ([the Contract section](README.md#contract-30)).

### Changed (breaking)

- **Tritanopia is simulated with Brettel, Viénot & Mollon 1997**, in place
  of Machado 2009's tritan matrix, which its authors call an approximation.
  Built from Viénot 1999's RGB to LMS matrix and the CVRL Judd-Vos color
  matching functions at 485 nm and 660 nm, with the neutral axis through
  the display's white, as libDaltonLens does, so every grey stays grey;
  every constant is recomputed from its source in `test/brettel.test.ts`. Every tritan ΔE moves, and a
  palette near the tritan floor can change verdict. Milder tritan forms
  still use Machado's rows and stay information only.
- **A milder protan or deutan form below the floor fails the audit**, where
  0.6 only reported it. The finding is a `separation` finding with
  `severity` set (0.1 to 0.9). Across 20,000 random palettes this turns
  about 0.8% (protan) and 0.5% (deutan) of passing palettes red at the
  default floor ([the study](docs/research/severity.md)).

### Added

- A Contract section in the README: exit codes, the schema file, the
  result's top-level fields and the semver rules, with a test that holds
  the field table to a real result.
- `BRETTEL_TRITAN`, `VIENOT_RGB_TO_LMS` and `SMITH_POKORNY_XYZ_TO_LMS` in
  the public exports.
- Every README example is run by the test suite and compared with the
  output it shows.
- A lead image the engine draws (`scripts/hero.ts`), held to the committed
  SVG by a test.
- `SECURITY.md`, `CONTRIBUTING.md` and issue forms.

### Fixed

- The suggestion search checks a candidate's own contrast and dichromacy
  separation before re-auditing the whole palette: the same suggestions,
  many times faster on failing palettes.
- The README's prevalence sentence now cites MedlinePlus.

### Security

- The MCP server is bundled with MCP SDK 1.32 and zod 4.6.7, which clear
  every open advisory against the versions 0.6 bundled. None of them
  reached this server, which speaks only stdio and validates two small
  tools, but a 1.0 should not ship them. `npm audit`: 0 vulnerabilities.

## 0.6.0

Deeper math. No existing build changes its verdict.

### Added

- **Suggested fixes.** For each palette slot in a separation or contrast
  finding, `result.suggestions` gives a hex to try: the same hue at the
  nearest OKLCH lightness where the slot clears every floor and no new kind
  of failure appears. The reports print it; nothing is applied.
- **Ramps.** `sequential` and `diverging`, in the config, the API and the
  MCP tool. Checks: lightness in order (`ramp-order`), adjacent steps apart
  under every simulation (`ramp-step`, new floor `minStepDeltaE`: 2, 1 or 4
  by mode), and for diverging, the two arms apart under each deficiency
  (`ramp-arms`). A config may give a ramp in place of `categorical`.
- **Milder colorblindness.** Machado's full Table 1, severities 0.1 to 1.0,
  as `MACHADO_TABLE`, pinned value for value, with every row checked to sum
  to 1. `result.severity` reports the worst severity per type; the reports
  print a line when a milder form is below the floor where dichromacy
  passes. Information only. The study behind it:
  `docs/research/severity.md` and `scripts/severity-corpus.mjs`.
- `docs/research/tritan.md`: what the tritan simulation is, and what
  pinning a better one would take.

## 0.5.0

Every face of the tool now speaks the same findings, in the shape its
reader needs, and points at the line that caused them.

### Added

- **Findings know where they came from.** `result.findings` gives each
  failure as `{ check, message, slots, role?, vision? }`. A run from a config
  file adds `result.sources`: the file and line that define every color.
- **Reports.** `--format text|json|markdown|sarif|github` picks what stdout
  gets; `--report <format>=<path>` writes more in the same run (`-` is
  stdout). `sarif` is SARIF 2.1.0 for GitHub code scanning; `github` is
  workflow annotations on the token's own file and line.
- **Color in the terminal**, with a swatch beside each slot: on a TTY by
  default, off with `NO_COLOR` or `--no-color`, on anywhere with
  `FORCE_COLOR` or `--color`. Reports written to files are never colored.
- **`init`** reads your stylesheet and proposes a config: the variables
  named like `--chart-1`, in numeric order, and the background. `--write`
  writes it and never overwrites.
- **A JSON Schema for the config**, `chartaudit.schema.json`, shipped in
  the package. Point `"$schema"` at it for completion in your editor.
- **`media`**, a config and theme key: a theme can read the blocks inside
  `@media (prefers-color-scheme: dark)`. A block one theme reads is no
  longer reported as skipped by the others.
- **MCP:** `audit_palette` takes `semantic_roles`, `text_roles` and
  `floors`. Both tools declare an output schema and return
  `structuredContent`; `content` is the JSON text, as before, then the text
  report. Bad input is a tool error with the message.
- **The Action** runs the CLI once for the log, the annotations, the job
  summary and the outputs, and takes `sarif-file` for code scanning, with a
  `sarif-file` output to hand to `upload-sarif`. On Actions, annotation and
  SARIF paths are relative to the checkout, so a run in a subdirectory
  points at the right file.

### Changed

- The text report says `PASS:` and `FAIL:` where it said `PASS —` and
  `FAIL —`. Exit codes are unchanged.
- Annotation titles name the check: `chart-color-audit contrast`, not
  `chart-color-audit`.

## 0.4.1

Each of these made the audit give a wrong answer, or say something untrue,
on ordinary input.

### Fixed

- **A `:root` inside `@media` overrode the real one.** A dark-mode block in
  `@media (prefers-color-scheme: dark)` was read over the light `:root`, so a
  light palette was audited on the dark background. Blocks inside `@media`,
  `@supports` and `@container` are now skipped, and the CLI names each one
  on stderr. `@layer` is read through. The CSS reader is now a scanner, so a
  brace or semicolon inside a string, `url()` or comment no longer throws it
  off, and a rule nested inside `:root` no longer overrides it.
- **A token named like a color resolved to the color.** With a tokens file
  that declares `tan`, the reference `tan` now means that token, not the CSS
  color tan.
- Two dead links: the README's own link to section 4, and the post-mortem's
  link to it.

### Added

- `readCssVars` returns, beside the variables, each one's line and the
  blocks skipped. `auditConfigFile` takes an `onNote` callback.
- The README says that JSON writes `null` where the API returns `Infinity`
  (one color, no pair to measure).
- Tests that pin OKLab to Ottosson's reference table, contrast to WCAG 2.2's
  definition and the deuteranopia, protanopia and tritanopia constants to
  the Machado table, value for value; invariants over 2,000 seeded random
  colors; every in-repo anchor in the docs; `--help` against the README.
- Dependabot for npm and GitHub Actions.

## 0.4.0

### Added

- **Themes.** `"themes": { "light": {}, "dark": { "selector": ".dark" } }`
  audits each theme on its own and fails the run if any fails. A theme may
  override any top-level key. The CLI prints one report per theme, `--json`
  prints `{ verdict, themes }`, the MCP `audit_tokens` tool returns the same,
  and the GitHub Action writes one summary section per theme. `loadThemes`,
  `auditConfigFile` and `isThemed` are exported.
- **Contrast between series.** `pairContrast` reports the lowest WCAG
  contrast between any two series. `floors.minPairContrast` (default `0`,
  off, in every mode) fails every pair below it, for charts whose series
  touch. No default floor changed.

### Changed

- **Installing the package pulls 2 packages and 2.6 MB, down from 93 and
  28 MB.** The MCP server's dependencies are bundled into `dist/mcp.js`;
  their licenses ship in `dist/THIRD-PARTY-LICENSES.txt`. culori is the only
  runtime dependency. `Floors` has a new `minPairContrast` field.
- CI runs on Linux, Windows and macOS with Node 20, 22 and 24, runs the built
  package on Node 18, and speaks MCP to the built server over stdio.

## 0.3.0

Each of these made the audit give a wrong answer, or fail, on ordinary input.

### Fixed

- **Transparency was ignored.** `transparent` and `rgba(0,0,0,0.1)` on white
  were measured as solid black, 21:1, and passed. A translucent color is now
  composited over the background before any check, which is how it renders.
  `colors[].hex` is the composited color and `colors[].alpha` carries the
  input's opacity. A translucent background is an error.
- **The last CSS declaration in a block was dropped when it had no
  semicolon**, so a valid `--bg:#fff}` reported "--bg not found".
  `!important` is stripped from values.
- **Aliases were not followed.** CSS `var(--other)`, `var(--other, fallback)`
  and `hsl(var(--other))` now resolve, through chains, with a clear error for
  an undeclared variable or a cycle. Design-token aliases (`"{path.to.token}"`)
  resolve the same way.
- **Design-token colors in the object form were skipped silently.**
  `{ colorSpace, components, alpha, hex }` is now read for every color space
  in the Design Tokens format.
- **`--colors` split on every comma**, breaking `rgb(255, 0, 0)`. Commas
  inside a color function are left alone.
- **Floors were not validated.** A floor that is not a number of 0 or more,
  or an unknown floor name, is now an error.
- Config and token paths are resolved with `node:path`, so Windows paths work.
- A flag given without its value (`--colors` with nothing after it) is an
  error.

### Changed

- **An unknown key in `chartaudit.config.json` is an error.** A typo in an
  optional key used to drop its check without a word. Keys starting with `$`
  (`$schema`) are allowed.
- A selector other than `:root` is read on top of `:root`, as the cascade
  applies it, so a `.dark` block that overrides a few variables works.
- `ColorRecord` has a new `alpha` field.

### Added

- `perVision[].failingPairs`: every pair under the floor, closest first. The
  failure line and the CLI list them, so one run shows the whole repair. The
  number of findings is unchanged.
- `compositeOver`, `resolveCssValue`, `tokenColorToCss` and `splitColors` are
  exported.

## 0.2.6

- Contrast is measured on the reported hex for wide-gamut and out-of-range
  colors (#1, reported by trackoor, credit https://ucsbplse.github.io/).
- GitHub Action: `uses: socraticstatic/chart-color-audit@v0.2.6`.
- The release workflow can be run by hand from `main`.
