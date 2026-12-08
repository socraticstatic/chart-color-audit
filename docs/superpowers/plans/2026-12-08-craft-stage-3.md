# Craft pass, Stage 3 (0.6.0): deeper math. Implementation plan

**Goal:** Ship 0.6.0. It reports what milder colorblindness does to a palette, audits sequential and diverging ramps, and suggests a fix for each failing slot. No existing build's verdict changes.

**Spec:** `docs/superpowers/specs/2026-12-08-craft-pass-design.md`, Stage 3.

**Branch:** `claude/craft-0.6.0`, landed through a PR with green CI, released from main by `release.yml`.

## What the research settled (2026-12-08, sources read that day)

- **Severity is not monotonic.** The corpus was 20,000 seeded random palettes of 2 to 10 colors plus Tableau 10, run against Machado's Table 1, 0.1 to 1.0, from the authors' page.
  - **Closest pair:** a milder severity brings the closest pair nearer than 1.0 does in 53% (protan), 38% (deutan) and 34% (tritan) of palettes.
  - **Verdict flips at the default floor (ΔE 2):** 0.8%, 0.5% and 0.8% of palettes that pass at 1.0 fail at a milder severity.
  - **Verdict flips at strict (ΔE 4):** 2.5%, 0.9% and 1.7%.
  - **Tableau 10:** its deutan minimum falls steadily, 6.98 at 0.1 to 0.66 at 1.0.
  - **Per the spec:** 0.6 reports the worst severity as information, and the verdict takes it only at 1.0. The script ships as `scripts/severity-corpus.mjs`; its output is in `docs/research/severity.md`.
- **Tritan.** Machado's paper calls its tritan model an approximation and does not model tritanopia; DaltonLens's review recommends Brettel 1997 for tritan. Brettel 1997 anchors the tritan half-planes at 485 nm and 660 nm about the neutral axis OE. Its sRGB constants depend on an RGB-to-LMS matrix (Viénot 1999) and on cone fundamentals at those wavelengths. 0.6 ships the research note `docs/research/tritan.md`, and numbers change only at 1.0, and only if every constant pins to a primary table.

## Tasks

### Task 1: Milder severities, reported
- **Engine:** `engine/cvd.ts` gains `MACHADO_TABLE` (protan, deutan, tritan, each 0.1 to 1.0, from Table 1), pinned value for value by test. `simulateRgb(rgb, type, severity = 1)` picks the row, and 1 stays the default.
- **Results:** `AuditResult.severity` lists one entry per CVD type: `{ mode, worstSeverity, minDeltaE, closestPair, wouldFail }`. It takes the worst over 0.1 to 1.0, uses the active CVD floor, and never touches `verdict`.
- **Reports:** text and Markdown add a line when `wouldFail` is true and the 1.0 check passed.
- **Tests:** the table equals the page; Tableau 10's deutan entry is severity 1.0 at 0.66; a seeded palette that flips gets `wouldFail` with an unchanged verdict.

### Task 2: Ramps
- **Config:** `sequential` (references, light to dark or dark to light) and `diverging` (references, arm to midpoint to arm, odd count) are new optional keys. `AuditInput.sequential` and `AuditInput.diverging` mirror them.
- **Checks:**
  - **Sequential:** OKLab L strictly monotonic, and adjacent steps at least `minStepDeltaE` apart under every simulation.
  - **Diverging:** each arm monotonic in L toward the midpoint, adjacent steps separated, and the two arms' matching steps separated under each CVD simulation.
- **New floors:** `minStepDeltaE` defaults to 2 in perceptual, 1 in redundant-encodings and 4 in strict.
- **Findings:** checks `ramp-order`, `ramp-step` and `ramp-arms`, with slots meaning ramp steps, plus `ramp` naming which ramp.
- **Everywhere else:** the schema, CONFIG_KEYS, SARIF rules and MCP inputs (`sequential`, `diverging`) all gain the new keys.
- **Tests:** a monotonic ramp passes; a swapped step fails order; a diverging ramp whose arms collide under deutan fails arms; a config without ramps gives the same result as 0.5.0.

### Task 3: Suggested fixes
- **Behavior:** for each slot named in a contrast or separation finding, search OKLCH lightness (hue and chroma kept, chroma reduced only to stay in gamut) in steps of 0.005. Search outward from the original. The first value where every floor of the full audit clears, with that slot replaced and no new finding, is the suggestion.
- **Result:** `AuditResult.suggestions` is `{ slot, from, to, deltaL }[]`. A slot with no fix inside L 0 to 1 gets no entry.
- **Reports:** text, Markdown and MCP show "try #xxxxxx for slot n". Suggestions are never applied.
- **Tests:**
  - Tableau 10's slot 6 (#edc948, 1.61:1) gets a suggestion that passes contrast and creates no new finding (re-audited in the test).
  - A passing palette has none.
  - A suggestion is always a valid 6-digit hex.

### Task 4: Docs and release 0.6.0
- **Docs:** `docs/research/severity.md` and `docs/research/tritan.md`, the README (ramps, suggestions, severity line), and the CHANGELOG.
- **Version:** bump to 0.6.0.
- **Ship:** gates, PR, CI watched in the background, merge, release, clean-install checks.
