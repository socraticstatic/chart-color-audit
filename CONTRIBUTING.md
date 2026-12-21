# Contributing

Thanks for looking. The package is small on purpose; changes that keep it
that way are the easiest to take.

## Setup

```bash
git clone https://github.com/socraticstatic/chart-color-audit
cd chart-color-audit
npm ci
```

The package runs on Node 18 or later. Developing it (the test runner and
the bundler) needs Node 22 or later. CI tests Linux, Windows and macOS on
Node 22 and 24, then runs the built package on Node 18 and 20.

## The gates

Run these before a pull request. CI runs the same ones.

```bash
npm run check:sync
npm run typecheck
npm test
npm run build
npm run test:mcp
npm run check:research
```

`npm test` also checks that every README example prints what the README
says it prints, and that `docs/hero.svg` is what the engine draws. If you
change the engine on purpose and the image moves, redraw it with
`npx vitest run test/hero.test.ts -u` and commit the new file.

## Where things live

```text
src/engine/model.ts       the shapes: input, result, findings, floor presets, enumerations
src/engine/validate.ts    input checks; errors thrown in a fixed order
src/engine/audit.ts       runs the checks in order and assembles the result
src/engine/checks/        one module per question: separation, contrast, semantic roles
src/engine/ramps.ts       sequential and diverging ramps
src/engine/suggest.ts     suggested fixes, found by re-running the audit on candidates
src/engine/color.ts       parsing, gamut mapping, OKLab ΔE, WCAG contrast
src/engine/cvd.ts         Machado 2009 and Brettel 1997, pinned to the papers
src/report/               text, Markdown, GitHub annotations, SARIF, SVG strip
src/cli-run.ts            the CLI, apart from the process
src/mcp-tool.ts           audit_palette, shared by every MCP host
```

Each check notes its findings in the order it finds them, and `audit.ts`
calls the checks in a fixed order, so `findings` keeps one order across
releases. A new check goes in `checks/`, is called from `audit.ts`, and
gets an entry in `FINDING_CHECKS`, `QUESTION_OF` and the SARIF rules.

## Rules for the math

- **Every constant cites a primary source.** A matrix, table or threshold
  comes from the paper or standard that defines it, linked in a comment,
  and a test pins its values to that source. This is not ceremony: an
  earlier version of the engine shipped a plausible, wrong deuteranopia
  matrix for nine weeks ([the postmortem](docs/POSTMORTEM.md)).
- **No default floor or verdict changes outside a major version.** People
  gate their builds on this tool. See the Contract section of the README.
- **No new runtime dependencies** without a strong reason. culori is the
  only one.

## Style

TypeScript strict. Messages a person reads are full sentences that say what
failed and what to do. Tests describe behavior in plain words.

## Reporting a wrong verdict

If the audit passes a palette you can show is hard to tell apart, or fails
one that is fine, open a "Palette the audit got wrong" issue. Those reports
are how the floors get better.
