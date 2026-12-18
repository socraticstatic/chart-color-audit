# What a Szafir gate would change

The question for 4.0: should separation gate on Szafir 2017's measured
chart-mark thresholds instead of CSS Color 4's gamut-mapping JND (OKLab
ΔE 2)? Nothing here changes a verdict. Run 2026-12-18 on 3.2.0.

## Method

`scripts/szafir-corpus.mjs` audits published palettes and 5,000 seeded
random palettes (3 to 8 colors) on white. For each it finds the lowest
predicted share of viewers who see any pair differ (`detectionShare`,
Szafir Eq. 4 to 7 and 14 to 16), at four point diameters and four line
thicknesses inside the range the study tested. "Normal vision and the three
simulated dichromacies" applies the normal-observer model to simulated
colors. That is an extrapolation: Szafir measured viewers with normal color
vision only.

```bash
npm run build && node scripts/szafir-corpus.mjs 5000
```

## Result

```
Published palettes on white. Today: separation verdict at OKLab ΔE 2. Then the lowest predicted share of viewers
who see the closest pair differ, over normal vision and the three simulated dichromacies.

palette              today   points  0.25°  0.5°    1°    2°   lines  0.05°  0.1°  0.2° 0.35°
d3 Category10        fail              11%   19%   24%   26%             11%   16%   18%   19%
Tableau 10           fail               5%    6%    7%    7%              2%    4%    5%    6%
Observable 10        pass              14%   20%   22%   23%              8%   14%   16%   17%
ColorBrewer Set1     pass              21%   28%   31%   32%             10%   19%   23%   24%
ColorBrewer Set2     fail              11%   15%   17%   18%              7%   11%   13%   13%
ColorBrewer Dark2    fail              13%   16%   18%   19%              6%   11%   13%   14%
Okabe-Ito            pass              57%   78%   88%   94%             30%   55%   67%   72%
IBM Carbon (10)      pass              33%   60%   73%   77%             27%   45%   55%   59%

The same, normal vision only (the population Szafir measured):

d3 Category10                          95%  100%  100%  100%             78%  100%  100%  100%
Tableau 10                             75%  100%  100%  100%             73%  100%  100%  100%
Observable 10                          98%  100%  100%  100%             77%  100%  100%  100%
ColorBrewer Set1                      100%  100%  100%  100%             88%  100%  100%  100%
ColorBrewer Set2                       70%  100%  100%  100%             63%   90%  100%  100%
ColorBrewer Dark2                     100%  100%  100%  100%             82%  100%  100%  100%
Okabe-Ito                             100%  100%  100%  100%             75%  100%  100%  100%
IBM Carbon (10)                        71%  100%  100%  100%             69%  100%  100%  100%

5000 seeded random palettes of 3 to 8 colors on white that pass today's separation floor:
share of them that a Szafir gate would fail, by required share of viewers and mark size

3836 of 5000 pass today.


normal vision and the three simulated dichromacies
required    pt 0.25°  pt 0.5°    pt 1°    pt 2° ln 0.05°  ln 0.1°  ln 0.2° ln 0.35°
50%            67.1%    40.2%    29.7%    25.2%    84.3%    59.8%    48.7%    44.3%
80%            87.4%    70.0%    61.0%    56.6%    96.1%    83.8%    76.6%    72.9%
95%            92.4%    78.1%    70.7%    67.4%    98.1%    89.6%    83.8%    81.3%

normal vision only
required    pt 0.25°  pt 0.5°    pt 1°    pt 2° ln 0.05°  ln 0.1°  ln 0.2° ln 0.35°
50%            10.4%     2.2%     1.4%     1.0%    19.0%     5.9%     3.6%     2.7%
80%            33.8%    10.7%     6.4%     5.5%    48.4%    21.2%    14.0%    12.0%
95%            47.0%    16.9%    10.7%     8.7%    61.6%    30.8%    21.8%    19.0%
```

## Reading it

- **Normal vision.** Every published palette clears 50% at 0.5° points and
  above. At the smallest tested point (0.25°), Tableau 10, Set2 and Carbon
  sit at 70 to 75%. Of random palettes that pass today, a 50% gate fails
  10% at 0.25° points and 1 to 2% at 1° and up; an 80% gate fails 34% at
  0.25°.
- **Simulated dichromacy.** Two palettes clear 50% at most sizes:
  Okabe-Ito, designed for color vision deficiency, at 7 of the 8 sizes, and
  IBM Carbon at 5 of 8 (points at 0.5° and up, lines at 0.2° and up). The
  other six clear it at none. Observable 10 and
  Set1 pass today's ΔE 2 under every simulation, yet the model predicts
  that only 20 to 30% of viewers would see their closest simulated pair
  differ. That gap is the strongest evidence that ΔE 2 is lax for
  dichromats. It is also the least certain number here, because it rests on
  the extrapolation.
- **Lines** fail more than points at every share, consistent with the
  thinner marks.

## Caveats

- 50% is the paper's definition of a just-noticeable difference, the same
  definition CSS Color 4's constant borrows. A higher share is a stronger
  promise, and the model is linear, so it is least certain far from 50%.
- The replication found thresholds up to an effect size of about 1 lower on
  L\* and a\* than the original (see [floors.md](floors.md)), so these
  shares lean conservative.
- Mark size depends on the viewing distance and display, which the audit
  cannot see. The study states 96 dpi at 30 inches and gives 0.25° as
  about 6 px and 2° as about 50 px, but that geometry gives twice those:
  1° spans 2 × 30 in × tan(0.5°) = 0.52 in, about 50 px at 96 dpi, so 0.25°
  is about 13 px and 2° about 100 px. Which mapping the measured thresholds
  belong to is unsettled, and a default mark size for any gate waits on it.
