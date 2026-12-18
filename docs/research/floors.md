# Where every default number comes from

Every number the audit gates on, with its source, or with the words
"design choice" where no study stands behind it. Read 2026-12-18 against
chart-color-audit 3.2.0. A number that changes a default verdict changes
only in a major version.

## Contrast: sourced

| floor | value | source |
|---|---|---|
| `minContrast` | 3:1 | [WCAG 2.2 SC 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html). Lines in a graph "should have 3:1 contrast against their background". Ratios are not rounded: "2.999:1 would not meet the 3:1 threshold", and the audit compares the raw ratio. |
| `minTextContrast`, `minLabelContrast` | 4.5:1 | [WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Text inside a graphic is held to 1.4.3, per 1.4.11's Understanding document. |
| `minPairContrast` | 0 (off); 3 with `chart.adjacent` | SC 1.4.11's pie chart examples: a reader has to "discern each slice of the pie chart from the others", and the passing example has "sufficient contrast around and between the slices". Off by default, because the audit cannot see whether series touch. |
| SC 1.4.1 note | info when a series pair is under 3:1 | [Understanding SC 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html): color may not be the only visual means; a 3:1 lightness difference counts as another cue, as do labels, patterns and text. |
| table and label exits | warn, not fail | SC 1.4.11 does not require a graphic for understanding when "the information is available in another form, such as in a table that follows the graph", or when text on the chart conveys it. With `chart.table`, this covers pair contrast between touching series too: the pie chart note says that when the values are "presented in a conforming manner", the slices "would not be required for understanding". Strict mode still fails. |

APCA Lc is reported beside each ratio and never gates. As of April 2026
WCAG 3 has no settled contrast algorithm, and APCA left the drafts in 2023
([Roselli](https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html)).

## Separation: partly sourced

| floor | value (perceptual / redundant-encodings / strict) | source |
|---|---|---|
| `minDeltaENormal`, `minDeltaECvd`, `minStepDeltaE`, `minDeltaEvsGrid`, `minDeltaEGray` (perceptual) | 2 | [CSS Color 4](https://www.w3.org/TR/css-color-4/#GM-chroma-local-MINDE) sets one JND to 0.02 in OKLab for gamut mapping, scaled from CIEDE2000's 2 in CIELAB. It is a threshold for a shift nobody notices, not a measured threshold for telling chart marks apart. Sourced as a number; not validated for this use. |
| COLLISION | below 1 | Design choice: half the JND above. |
| "well above the JND" band | 10 | Design choice. |
| redundant-encodings | 1 normal, 0.1 CVD and grayscale | Design choice: only an outright collision fails when another channel carries identity. |
| strict | 10 normal, 4 CVD, grayscale, steps and grid | Design choice. |
| `minDeltaEThin` | 4 / 2 / 10, advisory | Design choice: twice the floor. Its order agrees with Szafir 2017's line thresholds (below), but it is not fitted to them. |

### What the research says chart marks need

[Szafir 2017](https://par.nsf.gov/servlets/purl/10074616) measured the
CIELAB difference that a given share of viewers detect, for points, bars
and lines, as a function of size (2017 crowdsourced study; Eq. 5 to 16).
An [independent replication](https://arxiv.org/abs/2608.24789) (Hye,
McNutt and Isaacs, 2026, 144 participants) reproduced the pattern. Its 50%
thresholds for points:

| point diameter | L\* | a\* | b\* |
|---|---|---|---|
| 0.25° | 8.46 | 13.89 | 20.56 |
| 2.0° | 4.61 | 5.62 | 8.00 |

Converted to OKLab × 100 at four reference colors, the 2.0° thresholds are
about 4.0 on lightness, 2.8 on a\* and 1.6 to 2.4 on b\*; the 0.25°
thresholds about 4 to 7. CIELAB and OKLab units are not interchangeable:
on random near pairs, CIE76 runs 1.5 to 3.7 times OKLab × 100.

So a pair at ΔE 2 can sit below the point where even half of viewers see
any difference. Two blues, `#1f5fa8` and `#2766b0` (OKLab 2.38, ΔL\* 2.78),
pass the perceptual floor; Szafir's model predicts about 25% of viewers
see them differ as 2° points and 17% as 0.25° points.

Since 3.2 every result carries that prediction as `discriminability`. It
does not gate. Two things are contested and must be settled before it
does: the exact thresholds (the replication differs from the original by
an effect size of about 1 on L\* and a\*, and uncontrolled displays make
values setup-dependent), and which share of viewers a gate should promise.

### Proposed for 4.0, not decided

The corpus run is in [szafir-corpus.md](szafir-corpus.md).

Gate separation on Szafir's model at a stated share of viewers and a
declared or default mark size, chosen after a published corpus run shows
which verdicts flip (Tableau 10, Okabe-Ito, ColorBrewer, d3, shadcn and
Tailwind tokens, random palettes). The share is never chosen to make a
favored palette pass.

## Simulation: sourced

Machado 2009 for protan and deutan at every severity, Brettel 1997 for
tritanopia. See [tritan.md](tritan.md) and [severity.md](severity.md); every
constant is pinned in the tests. Limits: validation studies are small, tritan
models are barely tested against tritanopes, and the models ignore field size
and individual variation ([DaltonLens](https://daltonlens.org/opensource-cvd-simulation)).

## Not modeled

- Color naming. Heer and Stone 2012 show name distinctness matters when a
  reader matches a legend; it is not perceptual distance.
- Palette size. Healey 1996 found up to seven colors could be picked out
  rapidly under specific, well-separated conditions. Context, not a rule.

## Sources (read 2026-12-18)

- Szafir, "Modeling Color Difference for Visualization Design", IEEE VIS 2017: <https://par.nsf.gov/servlets/purl/10074616>
- Hye, McNutt, Isaacs, "Ten Years Later: Replicating Two Color Discrimination Studies", 2026: <https://arxiv.org/abs/2608.24789>
- W3C, Understanding SC 1.4.11: <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html>
- W3C, Understanding SC 1.4.1: <https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html>
- W3C, CSS Color 4, chroma reduction with local MINDE: <https://www.w3.org/TR/css-color-4/#GM-chroma-local-MINDE>
- Heer and Stone, "Color Naming Models for Color Selection, Image Editing and Palette Design", CHI 2012: <https://homes.cs.washington.edu/~jheer/files/color-names.pdf>
- Healey, "Choosing effective colours for data visualization", IEEE Visualization 1996: <https://www.csc2.ncsu.edu/faculty/healey/download/viz.96.pdf>
