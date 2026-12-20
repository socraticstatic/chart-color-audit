# chart-color-audit

<img src="https://raw.githubusercontent.com/socraticstatic/chart-color-audit/main/docs/hero.svg" width="820" alt="Tableau 10's ten colors on white, as designed and as simulated for deuteranopia. Slots 3 and 5, a red and a green, become nearly the same olive: ΔE 0.66 apart, under the floor of 2, so the audit fails.">

Accessibility audit for chart color palettes. Answers one question with math:
**can everyone still tell your data series apart?**

Plenty of tools check text contrast. This one checks the thing dashboards
actually break: whether your palette survives colorblindness. It simulates
deuteranopia and protanopia with the published
[Machado, Oliveira & Fernandes 2009](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html)
matrices, at full strength and at every milder severity, and tritanopia with
Brettel, Viénot & Mollon 1997. It measures pairwise separation in OKLab, checks
[WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
contrast against your background, and fails your build when a change quietly
breaks any of it.

## Four ways in. Pick yours.

| you are | you want | go to |
|---|---|---|
| a designer with a palette in hand | a verdict right now, nothing installed | [1 · Try a palette](#1--try-a-palette-nothing-to-install) |
| a team with tokens in a repo | the build to fail when a color change breaks accessibility | [2 · Gate your CI](#2--gate-your-ci) |
| an engineer building tooling | the audit as a typed function | [3 · Call it from code](#3--call-it-from-code) |
| working with Claude or another agent | the audit as an MCP tool, or the [Claude connector](https://claude.ai/directory/connectors/chart-color-audit) | [4 · Wire it into an agent](#4--wire-it-into-an-agent-mcp) |

## 1 · Try a palette (nothing to install)

```bash
npx chart-color-audit --colors "#4E79A7,#F28E2B,#E15759" --bg "#fff"
```

```
chart-color-audit · 3 colors on #ffffff · mode: perceptual

  vision          min ΔE   closest pair   reading
  · normal          14.6   2 ↔ 3        well above the JND
  · deutan          11.9   2 ↔ 3        well above the JND
  · protan          11.9   1 ↔ 3        well above the JND
  · tritan          10.9   2 ↔ 3        well above the JND
  · grayscale        5.2   1 ↔ 3        above the JND

  contrast vs background: worst 2.42:1 (slot 2, needs ≥ 3:1, APCA Lc 47.2 (advisory))
  ✗ slot 2 #f28e2b: 2.42:1
  contrast between series: lowest 1.24:1 (slots 1 ↔ 3)

  Szafir 2017, advisory: share of viewers with normal color vision who see the closest pair differ as points: nearly all at 0.25°, nearly all at 2° (slots 1 and 2).

  by question: normal vision pass · color vision deficiency pass · contrast fail · grayscale pass

  FAIL: 1 finding:
    · contrast: slot 2 (#f28e2b) is 2.42:1 vs. background (needs ≥ 3:1, WCAG 2.2 SC 1.4.11). If a label, an outline or a table carries this series, say so (chart.labeled, chart.outlined or chart.table; --labeled, --outlined or --table) and this becomes a warning.

  Suggested fixes, a nearby OKLCH color that clears the slot (re-run to confirm):
    try slot 2 #e57600 in place of #f28e2b (darker by 0.058 L, hue -5°, chroma +0.010)

  notes (never change the verdict):
    · use of color: 3 pairs of series are under 3:1 against each other (lowest 1.24:1, slots 1 and 3), so hue alone tells them apart. WCAG 2.2 SC 1.4.1 Use of Color (Level A) then needs another visible cue: a label, a pattern, a table, or 3:1 of lightness between them. Say so with chart.labeled or chart.table, or audit in redundant-encodings mode when a dash, shape or pattern carries identity.
```

Those three colors separate cleanly under every colorblind simulation. The
orange is 2.42:1 against white, below the 3:1 that
[WCAG 2.2 SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
asks of a mark the reader needs, and the build fails. Pale bars on white is
one of the oldest dashboard sins, and this is it, caught in numbers, with a
darker orange to try. If a label or an outline carries that series,
`--labeled` or `--outlined` says so and the miss becomes a warning. The
tool never assumes it.

On a terminal the report is in color, with a swatch beside each slot.
`NO_COLOR` turns that off, and `--format markdown`, `json`, `sarif` or
`github` give the same findings in other shapes.

**Exit codes: `0` pass or warnings only, `1` hard failure, `2` bad input.**
A warning (a grayscale miss, or sub-3:1 contrast on a mark you declared
labeled or outlined) does not fail the build. `--fail-on warn` is the
opt-in that makes warnings exit `3`, which fails a CI step. Set `gray` to `strict` or `print` when a grayscale miss
itself must be a hard failure.

## Reading the output

ΔE is OKLab Euclidean distance × 100. The floor of 2 comes from
[CSS Color 4](https://www.w3.org/TR/css-color-4/#GM-chroma-local-MINDE),
which uses 0.02 in OKLab as the just-noticeable difference in its gamut
mapping, scaled from CIEDE2000's 2 for CIELAB. That is a threshold for a
shift nobody notices. It was never measured on chart marks, and clearing it
does not mean a reader tells two series apart.

Chart marks need more, and smaller marks need more still.
[Szafir 2017](https://par.nsf.gov/servlets/purl/10074616) measured it for
points, bars and lines, and an independent
[2026 replication](https://arxiv.org/abs/2608.24789) found the same
pattern. So every result also carries `discriminability`: Szafir's
predicted share of viewers with normal color vision who see the closest
pair differ, at the smallest and largest mark the study tested. It is
advisory. It never changes the verdict in 3.x, and where the floors go next
is a measured decision for 4.0 ([floors](docs/research/floors.md), [corpus](docs/research/szafir-corpus.md)).

Against CIEDE2000, this ΔE is smaller on most pairs. On random sRGB pairs
with OKLab ΔE between 1 and 10, the ratio is about 0.74 at the median, and
the 10th to 90th percentile runs about 0.46 to 1.08
(`test/reference-vectors.test.ts` measures it on every CI run). The two
scales sit in the same neighborhood. They are not interchangeable, and
the gate stays OKLab. CIEDE2000 is reported beside it and never decides.

| reading | min ΔE | meaning |
|---|---|---|
| well above the JND | ≥ 10 | five times the gamut-mapping JND. A design choice, not a published threshold |
| above the JND | ≥ 2 | at or above the gamut-mapping JND. Not a promise for chart marks: read `discriminability` |
| patterns must carry identity | < 2, at or above the floor | color alone is thin; dash or shape should carry it |
| below the floor | below the floor, and ≥ 1 | short of this mode's floor, and not the same color |
| COLLISION | < 1, and below the floor | near-indistinguishable for these viewers |

In JSON the bands keep their 3.x keys: `clearly-distinct`,
`distinguishable`, `patterns-carry-identity`, `below-floor`, `collision`.
The floor depends on the mode (see [Floors](#floors)). In the default mode
the floor is 2, so ΔE 1.5 is "below the floor" and ΔE 0.7 is a COLLISION.
"patterns must carry identity" appears when the floor is below 2, as in
`redundant-encodings`. A strict-mode ΔE of 9.9 or 3.9 is below that mode's
floor. It is not a collision.

`by question` splits the verdict: normal vision, color vision deficiency,
contrast, grayscale, and (when it is not a pass) roles, ramps and grid.
A palette can serve one reader and fail another. Okabe-Ito on white, for
one, passes every color-vision check and fails contrast.

Notes never change the verdict. When two series are under 3:1 against each
other, only hue tells them apart, and
[WCAG 2.2 SC 1.4.1 Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
(Level A) needs another visible cue: a label, a pattern, a table, or that
3:1 of lightness. Most categorical palettes have such a pair, so the audit
says so unless `chart.labeled`, `chart.table` or `redundant-encodings` mode
says something else carries identity.

`closest pair` names the two slots (1-based) that came nearest. When more
than one pair is under the floor, every one is listed beneath the table and
in `perVision[].failingPairs`, closest first, so one run shows the whole
repair.

With one color there is no pair to measure: the API returns `Infinity` for
`minDeltaE` and `pairContrast.min`, and JSON, which cannot carry Infinity,
writes `null`.

`grayscale` is photopic Rec. 709 luminance: a black-and-white print or a
monochrome display. It is not a model of scotopic rod-monochromacy, and the
name `achromatopsia` was the wrong word for it. That name is still accepted
wherever a vision mode is given (`simulate(color, "achromatopsia")`) and is
reported as `grayscale`. A grayscale miss warns by default. It fails the
audit only when `gray` is `strict` or `print`.

Translucent colors (`rgba()`, 8-digit hex, `transparent`) are measured as
they render: composited over the background first. The background itself
must be opaque.

## CLI

```bash
npx chart-color-audit --colors <list> --bg <color> [options]
npx chart-color-audit [--config chartaudit.config.json]
npx chart-color-audit mcp
```

| flag | what it does |
|---|---|
| `--colors <list>` | comma-separated palette, any CSS color syntax: hex, `hsl()`, `rgb()`, `oklch()`, named, raw triples (`"222 47% 6%"`) |
| `--bg <color>` | background the marks render on |
| `--mode <mode>` | `perceptual` (default) · `redundant-encodings` · `strict` (see Floors) |
| `--config <path>` | config file, default `./chartaudit.config.json` |
| `--format <f>` | what stdout gets: `text` (default), `json`, `markdown`, `sarif` (2.1.0, for code scanning), `github` (workflow annotations on the token's own file and line) or `svg` (a strip of the palette under each simulation) |
| `--svg <file>` | audit the fills declared in an SVG chart, or the strokes when nothing is filled. `--bg` overrides a background the file declares |
| `--gray <policy>` | `advisory` (default), `strict`, or `print`. `print` is `strict`: grayscale misses fail |
| `--marks <kind>` | `line`, `point`, `bar`, or `area`. Lines and points warn below the thin-mark floor |
| `--labeled` | a label names the series. On a bar or area, contrast under 3:1 warns instead of failing |
| `--outlined` | a stroke carries the boundary. Same contrast treatment as `--labeled` on a large fill |
| `--table` | the chart's data is also in a table. Contrast under 3:1 warns on any mark ([SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html): "available in another form") |
| `--adjacent` | series touch (pie slices, unstroked stacks): every pair of series is held to 3:1 |
| `--grid <color>` | gridline or axis color, checked against each series |
| `--label <color>` | text drawn on the marks, checked against each series at the text floor |
| `--locked <slots>` | 1-based slots a suggestion must not move, comma-separated |
| `--scheme <s>` | `light` (default) or `dark`, choosing `light-dark()` |
| `--fail-on <bar>` | `fail` (default): warnings exit 0. `warn`: warnings exit 3 and fail CI |
| `--json` | same as `--format json`: `verdict`, `findings[]`, `failures[]`, `perVision[]`, `contrast[]`, `semantic[]`, `text[]` |
| `--report <f>=<path>` | also write format `f` to `path`, `-` for stdout; repeat it for several. Given `--report` and no `--format`, stdout gets only the reports sent to `-` |
| `--color`, `--no-color` | color the text report and show swatches. By default it is colored on a terminal, unless `NO_COLOR` is set; `FORCE_COLOR` turns it on anywhere |
| `--version`, `--help` | the usual |

## 2 · Gate your CI

Two files, no dependencies added.

**Step 1.** Put `chartaudit.config.json` in your repo root, pointed at the
tokens you already have. If your chart colors are CSS variables named like
`--chart-1`, `init` will write it for you:

```bash
npx chart-color-audit init            # prints the config it proposes
npx chart-color-audit init --write    # writes it; never overwrites
```

It looks in `src/app.css`, `app.css`, `src/index.css`, `src/app/globals.css`,
`app/globals.css`, `src/styles.css`, `src/theme.css`,
`src/styles/globals.css` and `styles/globals.css`, or the file you name with
`--tokens`. A Tailwind v4 `@theme` block is read along with `:root`.
`color-mix(in …)` and `light-dark(…)` resolve; `scheme` or a dark theme
picks the dark branch of `light-dark`. Every field, by hand:

```jsonc
{
  // Optional. Completion and checking in your editor.
  "$schema": "./node_modules/chart-color-audit/chartaudit.schema.json",

  // Where your tokens live: a .css file (custom properties) or a
  // W3C design-tokens .json file. Optional; you can also write
  // literal colors directly in the fields below.
  "tokens": "src/index.css",

  // CSS selector whose block holds the variables. Optional, default ":root".
  // Another selector (".dark") is read on top of ":root", as the cascade
  // applies it. Blocks inside @media, @supports or @container are not
  // read; the CLI names each one it skips.
  "selector": ":root",

  // Optional. A media query, as written after @media. Blocks inside that
  // @media are read on top of the plain ones. Usually set in a theme.
  "media": "(prefers-color-scheme: dark)",

  // REQUIRED. Your data-series colors, in slot order.
  // Each entry is a literal ("#4E79A7"), a CSS variable name from the
  // tokens file ("--chart-cat-1"), or a dotted path into design-tokens
  // JSON ("chart.categorical.1"). Aliases are followed: a CSS variable
  // set to var(--other) or hsl(var(--other)), and a token set to
  // "{other.token}".
  "categorical": ["--chart-cat-1", "--chart-cat-2", "--chart-cat-3"],

  // REQUIRED. The background your marks render on.
  "background": "--chart-bg",

  // Optional. Status colors, checked at 3:1 vs the background AND for
  // collisions against the palette: the classic silent failure where a
  // "positive" green KPI reads as data series 3 for deutan viewers.
  // Verdict semantics: "low-contrast" and "collision" FAIL the audit;
  // "cvd-risk" (collides with a slot only under CVD simulation) is
  // REPORTED but does not fail: semantic roles usually carry redundant
  // cues (position, icon, label). Treat cvd-risk as a review prompt.
  "semantic": { "positive": "--chart-positive", "muted": "--chart-muted" },

  // Optional. Tokens rendered as UI text (status labels, captions, table
  // numbers). Text needs 4.5:1 (SC 1.4.3), not the 3:1 mark floor.
  // Reusing mark tokens as text is the most common failure I have shipped:
  // one measured sweep found 111 instances of it in a single app.
  "text": { "positive": "--chart-positive-text" },

  // Optional. Floors preset, and per-floor overrides on top of it.
  "mode": "perceptual",
  "floors": { "minContrast": 3, "minTextContrast": 4.5 }
}
```

### Light and dark in one run

A palette that passes on white often fails on a dark background. Declare
`themes` and each one is audited on its own; the run fails if any fails.

```jsonc
{
  "tokens": "src/index.css",
  "categorical": ["--chart-cat-1", "--chart-cat-2"],
  "background": "--chart-bg",
  "themes": {
    "light": {},
    "dark": { "selector": ".dark" }
  }
}
```

If dark mode lives in a media query instead of a class, name the query:

```jsonc
"themes": {
  "light": {},
  "dark": { "media": "(prefers-color-scheme: dark)" }
}
```

A theme may override any top-level key. `semantic`, `text` and `floors`
merge key by key; every other key is replaced. A selector other than
`:root` is read on top of `:root`, so a `.dark` block only needs the
variables it changes. With `--json` a themed run prints
`{ "verdict", "themes": { "<name>": <result> } }`.

### Series that touch

By default each series is checked against the background, not against its
neighbors. For pie slices, or stacked bars and areas with no gap or stroke
between them, the shared edge is what a reader has to see. Set a floor and
every pair of series below it is a finding:

```jsonc
"chart": { "marks": "area", "adjacent": true }
```

`adjacent` holds every pair to the background floor, 3:1, as the
[SC 1.4.11 pie chart examples](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
ask. For another floor, set it directly: `"floors": { "minPairContrast": 4.5 }`.
With `table` as well, a pair below the floor warns instead of failing: the
same examples say that when the values are "presented in a conforming
manner", the slices "would not be required for understanding". Strict mode
still fails.

It is off (`0`) in every mode, because 3:1 between every pair is out of
reach for a palette of more than a few colors, and a gap or a stroke
between marks removes the need. The lowest pair is reported either way.

### Ramps for quantities

Heatmaps and choropleths use ramps, not categories, and a ramp fails in its
own ways. Give one in place of, or beside, `categorical`:

```jsonc
"sequential": ["--heat-1", "--heat-2", "--heat-3", "--heat-4", "--heat-5"],
"diverging": ["--div-neg-2", "--div-neg-1", "--div-mid", "--div-pos-1", "--div-pos-2"]
```

A sequential ramp must run one way in lightness, light to dark or dark to
light, because readers take lighter as less. Each step must be told from
the next under every simulation (`minStepDeltaE`, ΔE 2 by default). A
diverging ramp is two arms meeting at a midpoint: each arm must run toward
the midpoint, and the two sides must not read as one under any color
vision deficiency, the classic red against green. Ramp steps are not held
to the 3:1 background floor; the light end of a heatmap is meant to be
quiet.

### Milder colorblindness

The verdict simulates full dichromacy. Most people with a color vision
deficiency have a milder, anomalous form, and a milder form is not always
easier. Across 20,000 random palettes that pass at full strength, about
1 in 118 fail at a milder protan and about 1 in 205 at a milder deutan
([the study](docs/research/severity.md)). Every result reports the worst
of Machado's ten severities for each type. A protan or deutan severity
below the floor fails the audit, as a separation finding that names the
severity. Tritan's milder rows are Machado 0.1 to 0.9 and never decide the
verdict: Machado's authors call that tritan model an approximation, and
severity 1.0 is Brettel instead. A pair can jump by several ΔE between
Machado 0.9 and Brettel 1.0. That jump is flagged as a model boundary and
is not counted as a worse severity.

An unknown key in the config is an error, not a silent skip: a typo in
`semantic` or `text` would otherwise drop the check it names.

**Step 2.** Add the workflow:

```yaml
# .github/workflows/chart-colors.yml
on: [push, pull_request]
jobs:
  chart-colors:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: socraticstatic/chart-color-audit@v3
```

`@v3` follows every 3.x release, and 3.x never changes a default floor or
verdict ([the contract](#contract-30)). Pin `@v3.2.0` to hold one exact
version. `@v2` stays on 2.x, where sub-3:1 contrast with no chart context
only warns.

Done. A token edit that breaks a floor now fails the job with named
findings, in the PR, before anyone screenshots anything. Each finding is an
error annotation on the line of the token file that defines the color, and
the job summary carries the full table: every simulation, the closest pair
with its hex values, and every slot below the contrast floor. The two
advisory notes, use of color and discriminability, go to the summary and to
SARIF as notes, not to annotations: they fire on most palettes and never
change the verdict.

To keep findings in the repository's Security tab as well, write SARIF and
upload it:

```yaml
# .github/workflows/chart-colors.yml
on: [push, pull_request]
jobs:
  chart-colors:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v7
      - id: colors
        uses: socraticstatic/chart-color-audit@v3
        with:
          sarif-file: chart-colors.sarif
          fail-on-findings: "false"
      - uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: ${{ steps.colors.outputs.sarif-file }}
          category: chart-color-audit
```

### Action inputs

| input | default | what it does |
|---|---|---|
| `config` | `chartaudit.config.json` | config file path; ignored when `colors` is set |
| `colors` | | comma-separated palette, for a run with no config file |
| `background` | | background for `colors` |
| `mode` | | `perceptual` · `redundant-encodings` · `strict`; empty keeps the config's mode |
| `fail-on-findings` | `true` | `false` reports findings without failing the job |
| `working-directory` | `.` | where to run |
| `version` | the action's own release | npm version of chart-color-audit to run |
| `sarif-file` | | also write a SARIF 2.1.0 report here, relative to `working-directory` |
| `cli` | | command to run instead of the npm package, e.g. `npx --no-install chart-color-audit` to use the version in your own `package.json` |

Outputs: `verdict` (`pass`, `warn`, or `fail`), `findings` (hard failures),
`warnings`, and `sarif-file` (the report's absolute path, when you asked for
one). `fail-on-warn` defaults to false, so a warn verdict does not fail the
job.

The action pins the npm package to the version it was released with, so a
workflow pinned to a tag runs the same math every time.

Prefer no action at all? `- run: npx chart-color-audit` is the whole gate:
exit `0` for a pass or for warnings only, `1` for a hard failure, `2` for bad input. `--fail-on warn` makes warnings exit `3`. Add `--report github=-` for the
annotations and `--report markdown=$GITHUB_STEP_SUMMARY` for the summary.
Or `npm i -D chart-color-audit` and call it from a package script. Same
behavior.

## The famous-palette test

```bash
npx chart-color-audit --colors "#4E79A7,#F28E2B,#E15759,#76B7B2,#59A14F,#EDC948,#B07AA1,#FF9DA7,#9C755F,#BAB0AC" --bg "#fff"
```

That is Tableau 10, one of the most-shipped chart palettes on earth, on a
white dashboard:

```
  ...
  ✗ deutan           0.7   3 ↔ 5        COLLISION
  ✗ protan           0.9   4 ↔ 10       COLLISION
  · tritan           4.7   7 ↔ 9        above the JND
  ⚠ grayscale        1.6   2 ↔ 4        below the floor
  ...
  FAIL: 7 findings, plus 1 warning:
```

Its red and green sit ΔE 0.7 apart under deuteranopia simulation.
About 1 in 12 men of Northern European ancestry has red-green color vision
deficiency ([MedlinePlus](https://medlineplus.gov/genetics/condition/color-vision-deficiency/)).
For those with its strongest forms, series 3 and series 5 on that chart are
the same color; for the milder forms they draw closer with every step of
severity. Five of its ten colors are also under 3:1 on white. Nothing in
code review catches this. A simulation of the average observer does, and
it is worth knowing its limits: CVD models are validated on small groups,
and tritan models barely at all
([DaltonLens](https://daltonlens.org/opensource-cvd-simulation)).

## 3 · Call it from code

```bash
npm i chart-color-audit
```

```ts
import { audit } from "chart-color-audit";

const result = audit({
  colors: ["#4E79A7", "#F28E2B", "#E15759"],
  background: "#ffffff",
  // optional: semanticRoles, textRoles, sequential, diverging, mode, floors
});

result.verdict;     // "pass" | "warn" | "fail"
result.findings;    // each failure: check, slots or role, message
result.failures;    // the same messages as plain strings, empty on pass
result.perVision;   // per simulation: minDeltaE, closestPair, band
result.suggestions; // for each failing slot, a hex to try
result.severity;    // the worst milder form of each deficiency, for information
```

Fully typed. One runtime dependency, [culori](https://culorijs.org/) for
color math. The MCP server's own dependencies are bundled into the build,
so an install is two packages. No DOM, no network.

## 4 · Wire it into an agent (MCP)

Let an agent audit colors mid-conversation:

```bash
claude mcp add chart-color-audit -- npx chart-color-audit mcp
```

Two read-only tools: `audit_palette` (paste colors, and optionally
`semantic_roles`, `text_roles`, `sequential`, `diverging` and `floors`) and `audit_tokens` (point at a
config). Both return structured output under a declared schema, plus the
text report. Ask "is this palette colorblind-safe on white?" and the answer
comes back with measurements instead of vibes.

No install? **Chart Color Audit is published in Claude's connector
directory:** [claude.ai/directory/connectors/chart-color-audit](https://claude.ai/directory/connectors/chart-color-audit).
Connect it once and Claude on the web, desktop, and mobile can call
`audit_palette`, `solve_palette`, `simulate_palette`, and `build_ramp` from
the hosted endpoint, with this same `audit_palette` behind every verdict.
A Claude plugin pairs the connector with a skill that reads the verdict.
Other MCP servers can register the identical tool from
`chart-color-audit/mcp`. See [Hosted connector and Claude plugin](docs/connector.md).

Listed in the [official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=chart-color-audit)
as `io.github.socraticstatic/chart-color-audit` and on
[Glama](https://glama.ai/mcp/servers/socraticstatic/chart-color-audit).

## Floors

| mode | fails when | for |
|---|---|---|
| `perceptual` (default) | any pair lands below ΔE 2 under normal vision or a dichromacy, or contrast < 3:1 on a mark that has to carry the meaning | palettes where color alone carries identity |
| `redundant-encodings` | outright collision only (ΔE < 1 normal / < 0.1 CVD) | design systems pairing every color with a dash/decal/shape channel |
| `strict` | below ΔE 10 normal / ΔE 4 CVD | when you want a wide margin. The numbers are design choices, not published thresholds |

Grayscale uses its own floor (`minDeltaEGray`: 2, 0.1, or 4) and warns
unless `gray` is `strict` or `print`. A bar or area you declare labeled or
outlined warns, rather than fails, below 3:1.
[WCAG 2.2 SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
says the 3:1 floor applies where the mark itself is required to understand
the content, not to a filled shape whose label or stroke carries it. The
audit cannot see your chart, so it does not guess: with no chart context a
mark is required, and 3:1 is a hard floor. An outline is only an exit if
the outline itself clears 3:1. Any mark, lines included, warns rather than
fails when `chart.table` says the data is also in a table, the Understanding
document's "available in another form".

Where every default number comes from, and which ones are design choices
with no study behind them, is in [docs/research/floors.md](docs/research/floors.md).

Ramp steps are held to ΔE 2 (perceptual), 1 (redundant-encodings) or 4
(strict) between neighbors, as `minStepDeltaE`. Text tokens are checked at
4.5:1 in every mode. Changing default floors is
a **major version**, always: a CI gate that tightens defaults in a patch
release breaks builds and trust ([the contract](#contract-30)).

## Contract (3.0)

From 3.0 these are promises, and only a major version breaks one. 3.0
changes one default verdict back: with no chart context, contrast under
3:1 is a hard failure again, as it was in 1.x. Everything else 2.0 changed
stands: grayscale misses warn, a result can be `"warn"`, and wide-gamut
inputs are gamut-mapped. See the migration notes in
[CHANGELOG.md](CHANGELOG.md).

**Exit codes.** `0` pass, or warnings only. `1` one or more hard findings. `2` a
usage or input error: a bad flag, an unreadable color, a config that does
not validate. `3` warnings only, and only with `--fail-on warn` (or the
Action input `fail-on-warn`). A plain `npx chart-color-audit` does not fail
the build on a warning.

**The config** is described by
[`chartaudit.schema.json`](chartaudit.schema.json) (JSON Schema 2020-12),
shipped in the package. Point `$schema` at it for completion in your editor.

**The result** of `audit()`, `--json` and the MCP tool's structured output
has these top-level fields. A config with themes wraps one per theme:
`{ verdict, themes: { name: result } }`.

| field | what it holds |
|---|---|
| `verdict` | `"pass"`, `"warn"`, or `"fail"` |
| `findings` | each hard failure, warning, and note: `check`, `level` (`fail`, `warn`, or `info`), `slots`, `message`, and `vision`, `role`, `ramp` or `severity` where they apply. `info` does not change the verdict. From 3.2 the notes include `use-of-color` (SC 1.4.1) and `discriminability` |
| `failures` | the hard findings, as sentences. Empty unless the verdict is `"fail"` |
| `warnings` | the advisory findings, as sentences. Includes grayscale unless `gray` is strict |
| `gray` | `"advisory"` or `"strict"` |
| `chart` | the mark context, or `null` |
| `colors` | each slot as rendered, with its input and any alpha |
| `background` | the background as hex and as given |
| `mode` | the floors preset |
| `floors` | the floors in force |
| `perVision` | separation under normal vision and each simulation |
| `contrast` | each slot's contrast against the background |
| `pairContrast` | contrast between series |
| `semantic` | one entry per semantic role |
| `text` | one entry per text role |
| `severity` | the worst milder severity per type |
| `ramps` | one entry per sequential or diverging ramp |
| `byQuestion` | the verdict per question: `normalVision`, `colorVision`, `contrast`, `grayscale`, `other`. The overall `verdict` is the worst of them |
| `discriminability` | advisory: Szafir 2017's predicted share of viewers who see the closest pair differ, as points or lines, at the smallest and largest size the study tested. `null` with one color |
| `suggestions` | for each hard-failing slot, a nearby OKLCH color to try (`to`, with `deltaL`, `deltaC`, `deltaH`), or a `note` when no hue-preserving color clears it |

**Versions.** A patch fixes a bug and changes no default verdict. A minor
adds: a field, a config key, a format, or a check that runs only behind a
new key. A major changes a default floor or a default verdict, or removes
anything above.

## Honest scope

Tokens in, findings out. This audits declared palette colors. It does not
render charts, screenshot pixels, or crawl pages. Contrast checkers for
text exist in plenty; what this adds is the part I could not find anywhere
else: CVD-simulated *series separation*, as a build gate and an MCP tool.

Its tritanopia is Brettel, Viénot & Mollon 1997, built from Viénot 1999's matrix and the CVRL
Judd-Vos color matching functions; every constant is pinned to its source in
the tests ([the derivation](docs/research/tritan.md)). Milder tritan forms
still come from Machado's model, which is why they inform and never fail.

## Where this came from

The engine was extracted from a
[chart color system](https://socraticstatic.github.io/Visualizations/)
whose own history proves the point: an "accuracy fix" commit once replaced
the correct deuteranopia matrix with confident, plausible, fabricated
values, and review passed it. Only a pinned regression test would have
caught it, so this package pins the matrices against the published paper in
its test suite, permanently.

**The full story: [docs/POSTMORTEM.md](docs/POSTMORTEM.md)**: nine weeks
of a wrong matrix, the AI-co-authored commit that forged it, and why the
math now checks the math.

## Consulting

I audit dashboards and design systems for exactly these failures.
30 years of UX practice, and the math above to prove findings instead of
arguing them. **micah@conscious-shell.com**

MIT © [Micah Boswell](https://conscious-shell.com)
