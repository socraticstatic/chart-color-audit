# Is full colorblindness always the worst case?

The question: the verdict simulates deuteranopia, protanopia and tritanopia
at severity 1.0, full dichromacy. Machado, Oliveira and Fernandes publish
matrices for severities 0.1 to 1.0 as well, which model the milder,
anomalous forms. If 1.0 were always the hardest case, a palette that passes
at 1.0 would pass at every severity, and the milder forms could be left out.

## Method

`scripts/severity-corpus.mjs` runs the package's own copy of Table 1
(`MACHADO_TABLE`, pinned to the authors' page by `test/cvd.test.ts`) over
20,000 seeded random palettes of 2 to 10 colors. For each palette and type
it takes the smallest pairwise OKLab ΔE at each severity and compares the
worst severity with 1.0.

```bash
npm run build && node scripts/severity-corpus.mjs
```

## Result (2026-12-08)

```
type    milder min lower   pass at 1.0, fail milder (floor 2)   (floor 4)
protan             53.0%                  149 of 17631 (0.8%)      332 of 13477 (2.5%)
deutan             37.6%                   86 of 17601 (0.5%)      121 of 13068 (0.9%)
tritan             34.2%                  140 of 18449 (0.8%)      254 of 14525 (1.7%)
```

No. In a third to a half of palettes a milder severity brings the closest
pair nearer than 1.0 does. The anomalous forms do not just shrink the
dichromat's confusions; they move colors along different paths, and a pair
can cross on the way. Most of the time the crossing stays above the floor.
About 1 palette in 118 (protan, 149 of 17631) and 1 in 205 (deutan, 86 of
17601) that passes at the default floor fails at a milder severity. At the
strict floor, up to 1 in 40.

Tableau 10 under deutan is the ordinary case: its closest pair falls
steadily from ΔE 6.98 at 0.1 to 0.66 at 1.0.

## What the package does with it

From 0.6.0 every result carries `severity`: for each type, the worst
severity, its minimum ΔE and pair, and whether that is below the floor.
0.6 only reported it, since a verdict change belongs in a major version.

From 1.0 a protan or deutan severity below the floor, where dichromacy
passes, fails the audit: a `separation` finding with `severity` set. By the
corpus above that turns about 0.8% (protan) and 0.5% (deutan) of passing
random palettes red at the default floor. Tritan's milder rows stay
information only, because they come from the model its authors call an
approximation for tritans.

## Sources

- Machado, Oliveira, Fernandes, "A Physiologically-based Model for
  Simulation of Color Vision Deficiency", IEEE TVCG 15(6), 2009. Table 1 and
  errata: <https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html>
  (read 2026-12-08). The authors suggest interpolating between rows for
  severities between them; this package uses the published rows only.
