---
name: chart-palette-audit
description: Audit chart and data-visualization colors for colorblind safety and WCAG contrast, and read the verdict correctly. Use when someone shares chart colors, a palette, design tokens, or a chart spec and asks whether it is accessible, colorblind-safe, distinguishable, or ready to ship, or when you are about to recommend chart colors yourself.
---

# Chart palette audit

Answer one question with measurement, not taste: can everyone still tell the
data series apart, and can they see the marks at all? Use the
`audit_palette` tool from the chart-color-audit server. Do not eyeball hex
values or reason about color from names; the tool simulates color vision
deficiency and measures, and your job is to run it and read it.

## When to run it

Run `audit_palette` when any of these is true:

- The person gives chart colors in any CSS syntax (hex, rgb(), hsl(), oklch(), named) and a background, or you can infer the background from context (most charts are on white or a near-black dark theme).
- The person asks whether a palette is colorblind-safe, accessible, WCAG compliant, or distinct enough.
- You are about to propose chart colors. Audit your own proposal before you present it, and present the numbers with it.

If the background is unknown and matters, ask once. If the chart has a light
and a dark theme, audit each background separately; a palette that passes on
white can fail on dark.

## What to pass

- `colors`: the series colors in slot order, exactly as given.
- `background`: the surface the marks sit on.
- `chart`: describe the marks when you know them. `marks` is `line`, `point`, `bar`, or `area`. Set `labeled: true` when every bar or area carries a direct text label, `outlined: true` when marks have a contrasting border, `table: true` when the same data is also shown as a table, and `adjacent: true` for pie slices or stacked bars and areas with nothing between them. These change the contrast verdict, so do not set them unless they are true.
- `semantic_roles` for meaning-bearing colors such as `positive`, `negative`, `muted`, so collisions with series colors are caught.
- `sequential` or `diverging` for ramps, in order.
- `mode`: leave it at the default (`perceptual`) unless the person says color is backed by another channel (dash patterns, shapes, direct labels on every series), in which case use `redundant-encodings`. Use `strict` only when asked for high-margin separation, such as for projectors or control rooms.

## Reading the result

The verdict is `pass`, `warn`, or `fail`. Report it first, then the evidence.

- **fail** means at least one hard finding: two series fall below the ΔE floor under normal vision or a simulated deficiency, or a mark that must carry meaning sits below 3:1 contrast against the background (WCAG 2.2 SC 1.4.11). Say which slots, under which vision, with the measured number.
- **warn** means every issue is advisory. Grayscale misses warn by default. A labeled or outlined bar or area under 3:1 warns rather than fails, because something else carries the meaning. A warning does not fail the audit; say what it is and let the person decide.
- **pass** means no findings. Say so plainly with the closest pair's ΔE.

`byQuestion` splits the verdict (normal vision, color vision deficiency,
contrast, grayscale, other). Lead with it when one question fails and the
others pass: "separates well for colorblind readers, fails contrast on
white" is truer than "fails".

Notes (`level: info`) never change the verdict, but say them:
`use-of-color` means some series differ by hue alone, which needs a label,
pattern or table under WCAG SC 1.4.1; `discriminability` gives Szafir
2017's predicted share of viewers who see the closest pair differ at
small and large mark sizes. A pass with a low share is not a promise that
readers tell those series apart.

Quote numbers, not adjectives. ΔE below 2 is the default hard floor; it is
CSS Color 4's gamut-mapping JND, not a measured threshold for chart marks,
so never say a pair above it is "distinguishable" without the
`discriminability` share. A `COLLISION` means
ΔE below 1. The simulations are Machado 2009 for deuteranopia and
protanopia and Brettel 1997 for tritanopia; name the deficiency affected
("red and green slots collapse for deuteranopes, ΔE 1.3"), since that tells
the person who loses the information.

## Fixing a failure

The result's `suggestions` carry, for each hard-failing slot, a nearby OKLCH
color that clears it without creating a new hard failure, or a note that no
hue-preserving fix exists and a label or outline is needed instead. The
suggestions are designed to be applied together.

1. Offer the suggested colors as a set, with the slot each replaces.
2. Run `audit_palette` again on the revised palette and report the new verdict before calling it fixed.
3. If the person needs a slot kept as is (a brand color), pass its zero-based index in `locked` and audit again.
4. When color alone cannot carry the distinction, say so and recommend a second channel: direct labels, dash patterns, or marker shapes. That is often the right answer for more than eight series.

## Boundaries

`audit_palette` audits; it does not generate palettes. When the same
server offers tools that solve or ramp a palette, audit their output with
`audit_palette` before presenting it, and report that verdict. It measures
color, not the chart as a whole: it cannot see legend placement, label
legibility in the rendered image, or whether the chart type suits the data.
Say so when those matter.

For checking palettes in a codebase on every commit, point the person to the
CLI and GitHub Action in the
[chart-color-audit README](https://github.com/socraticstatic/chart-color-audit#readme).
