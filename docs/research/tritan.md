# Tritan: what the audit simulates, and what would be better

## Where things stand

Up to 0.6 the audit simulated tritanopia with Machado 2009's severity 1.0
matrix, the same family as deutan and protan. That was the weakest of the
three, and 1.0 replaces it with Brettel 1997 (see Decision).

- Machado, Oliveira and Fernandes model anomalous trichromacy by shifting
  the peak of the faulty cone's response. For the S cones no such shift is
  established; the paper says it simulates tritanomaly "only as an
  approximation" and restrains the model from trying to model tritanopia
  (as quoted in DaltonLens's review, below).
- DaltonLens's review of open-source simulations, which compares the
  methods side by side, recommends Brettel, Viénot and Mollon 1997 for
  tritanopia, and Viénot 1999 or Machado 2009 for protanopia and
  deuteranopia.
- Table 1's tritan matrices do not move steadily with severity. Their first
  entry falls from 0.93 at 0.1 to 0.90 at 0.2, rises to 1.28 at 0.9, and
  falls again to 1.26 at 1.0; the protan and deutan first entries fall
  steadily. The severity corpus also shows the largest gaps for tritan
  (`docs/research/severity.md`).

## The alternative: Brettel 1997

Brettel, Viénot and Mollon, "Computerized simulation of color appearance
for dichromats", JOSA A 14(10), 1997, pp. 2647 to 2655. The dichromat's
colors lie on two half-planes in LMS space that meet at the neutral axis
OE. For tritanopes the half-planes are anchored at a red of about 660 nm and
a blue-green of about 485 nm, taken from a case of unilateral acquired
tritanopia. A color is replaced by the point on the half-plane on its side
of the axis that shares its L and M responses.

To implement it in sRGB, three things must be fixed, and each must come
from a primary table:

1. An sRGB to LMS matrix. Viénot, Brettel and Mollon 1999 ("Digital video
   colourmaps for checking the legibility of displays by dichromats", Color
   Research & Application 24(4)) derive one for a typical display; its
   Table 2 covers protan and deutan only, and the tritan case is left to
   the 1997 paper.
2. The LMS responses at 485 nm and 660 nm, from the same cone fundamentals
   the matrix assumes.
3. The neutral stimulus E (equal-energy white, or the display white).

## Decision

0.6 changed no numbers. All three inputs were then read from their
sources and pinned, so 1.0 adopts Brettel's tritan for dichromacy:

1. Viénot 1999's RGB to LMS matrix; its inverse, computed, matches the one
   the paper prints to five decimal places.
2. LMS at 485 nm and 660 nm from the CVRL Judd-Vos color matching functions
   (`test/fixtures/cvrl-ciexyzjv.csv`) through the Smith-Pokorny matrix.
3. The neutral axis through the display's white, RGB (1, 1, 1), in place
   of the paper's equal-energy E. A first build used E, summed over the
   same CVRL table; because E is not D65, every grey took a blue cast
   (#808080 became #817f85), which the conscious-shell copy's grey test
   caught. libDaltonLens computes its planes "using RGB white as the
   neutral element, not the equal-energy E" and notes Brettel
   implementations, Vischeck among them, commonly do. Now every grey maps
   to itself exactly.

`test/brettel.test.ts` recomputes each constant from those tables. White
stays white. Viénot's matrix is built for a display whose white is the
Judd-Vos point xy 0.3157, 0.3345, not CIE D65 (xy 0.3127, 0.3290). Milder
tritan forms still use Machado's rows (0.1 to 0.9) and are reported only,
never decisive. Severity 1.0 is Brettel, so a pair can jump by several ΔE
between 0.9 and 1.0. That jump is a model boundary. The severity sweep does
not treat it as a worse severity, and the report says so when the jump
lands near the floor.

## Sources (read 2026-12-08)

- Brettel, Viénot, Mollon 1997: <https://vision.psychol.cam.ac.uk/jdmollon/papers/Dichromat_simulation.pdf>
- Viénot, Brettel, Mollon 1999: <https://vision.psychol.cam.ac.uk/jdmollon/papers/colourmaps.pdf>
- libDaltonLens (the neutral-axis choice): <https://github.com/DaltonLens/libDaltonLens/blob/master/libDaltonLens.c>
- CVRL, CIE 1931 2-degree CMFs with Judd-Vos corrections: <http://www.cvrl.org/> (ciexyzjv.csv)
- DaltonLens, "Review of Open Source Color Blindness Simulations": <https://daltonlens.org/opensource-cvd-simulation>
- Machado 2009, authors' page: <https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html>
