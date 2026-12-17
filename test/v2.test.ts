import { describe, expect, it } from "vitest";
import { formatHex } from "culori";
import { audit } from "../src/engine/audit.js";
import { apcaContrast } from "../src/engine/apca.js";
import { deltaE, parseColor, simulate } from "../src/engine/color.js";
import { formatMeasure } from "../src/engine/format.js";
import { readCssVars } from "../src/parsers/css.js";
import { readSvgChart } from "../src/parsers/svg.js";
import { proposeConfig } from "../src/init.js";
import { renderStrip } from "../src/report/strip.js";
import { resolveConfig, validateConfig } from "../src/config.js";

describe("display rounding", () => {
  it("does not print a failing value on the passing side of the floor", () => {
    expect(formatMeasure(2.9953, 2, 3)).toBe("2.995");
    expect(formatMeasure(1.995, 2, 2)).toBe("1.995");
    expect(Number(formatMeasure(2.9953, 2, 3))).toBeLessThan(3);
    expect(formatMeasure(2.42, 2, 3)).toBe("2.42");
    expect(Number(formatMeasure(2.9999999999, 2, 3))).toBeLessThan(3);
  });
});

describe("grayscale is not achromatopsia", () => {
  it("reports grayscale and still accepts the old name", () => {
    const c = parseColor("#ff0000")!;
    expect(simulate(c, "achromatopsia").hex).toBe(simulate(c, "grayscale").hex);
    const r = audit({ colors: ["#ff0000", "#00ff00"], background: "#fff", floors: { minContrast: 0 } });
    expect(r.perVision.map((v) => v.mode)).toContain("grayscale");
    expect(r.perVision.map((v) => v.mode)).not.toContain("achromatopsia");
  });
});

describe("chart context", () => {
  const yellows = ["#F0E442", "#0072B2"];
  it("warns, rather than fails, when a labeled bar is under 3:1", () => {
    const r = audit({ colors: yellows, background: "#fff", chart: { marks: "bar", labeled: true } });
    const contrast = r.findings.filter((f) => f.check === "contrast");
    expect(contrast.length).toBeGreaterThan(0);
    expect(contrast.every((f) => f.level === "warn")).toBe(true);
    expect(r.failures.some((f) => f.startsWith("contrast"))).toBe(false);
  });

  it("warns when a line is past the large-patch floor but under the thin-mark floor", () => {
    const a = formatHex({ mode: "oklch", l: 0.45, c: 0.12, h: 250 })!;
    const b = formatHex({ mode: "oklch", l: 0.48, c: 0.12, h: 250 })!;
    const gap = deltaE(parseColor(a)!, parseColor(b)!);
    expect(gap).toBeGreaterThan(2);
    expect(gap).toBeLessThan(4);
    const r = audit({ colors: [a, b], background: "#fff", chart: { marks: "line" } });
    expect(r.findings.some((f) => f.check === "thin-mark" && f.level === "warn")).toBe(true);
  });
});

describe("modern CSS", () => {
  it("mixes colors and resolves light-dark with the scheme", () => {
    expect(parseColor("color-mix(in srgb, white 50%, black)")!.hex).toBe("#808080");
    expect(parseColor("light-dark(#ffffff, #000000)", "dark")!.hex).toBe("#000000");
    expect(parseColor("light-dark(#ffffff, #000000)", "light")!.hex).toBe("#ffffff");
  });

  it("accepts a leading percentage, longer hue, and a short percentage sum", () => {
    const leading = parseColor("color-mix(in srgb, 30% red, blue)");
    expect(leading).not.toBeNull();
    expect(leading!.hex).not.toBe("#ff0000");
    const longer = parseColor("color-mix(in oklch longer hue, red, blue)");
    const shorter = parseColor("color-mix(in oklch shorter hue, red, blue)");
    expect(longer!.hex).not.toBe(shorter!.hex);
    const scaled = parseColor("color-mix(in srgb, red 40%, blue 40%)")!;
    expect(scaled.alpha).toBeCloseTo(0.8, 2);
    expect(scaled.alpha).toBeLessThan(1);
    expect(parseColor("COLOR-MIX(in srgb, white, black)")!.hex).toBe("#808080");
    expect(parseColor("color-mix(in rec2020, white, black)")).not.toBeNull();
  });

  it("reads Tailwind v4 @theme and init can see those chart variables", () => {
    const css = `@theme {\n  --color-chart-1: #2456a4;\n  --color-chart-2: #b03a2e;\n  --color-background: #ffffff;\n}\n`;
    expect(readCssVars(css).vars["--color-chart-1"]).toBe("#2456a4");
    const proposed = proposeConfig(css, "src/app.css");
    expect(proposed.categorical).toEqual(["--color-chart-1", "--color-chart-2"]);
  });

  it("does not list a Tailwind alias of the same chart slot twice", () => {
    const css = `:root { --chart-1: #2456a4; --chart-2: #b03a2e; }
      @theme { --color-chart-1: var(--chart-1); --color-chart-2: var(--chart-2); }`;
    expect(proposeConfig(css, "app.css").categorical).toEqual(["--chart-1", "--chart-2"]);
  });

  it("accepts color-mix as a color reference in a config", () => {
    const config = validateConfig(
      {
        categorical: ["color-mix(in oklch, var(--a) 40%, var(--b))"],
        background: "--bg",
      },
      "c.json"
    );
    expect(config.categorical?.[0]).toContain("color-mix");
  });
});

describe("SVG charts and the strip", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" fill="#ffffff">
    <rect width="100%" height="100%" fill="#ffffff"/>
    <rect fill="#2456A4"/>
    <circle fill="#B03A2E" stroke="#111111"/>
    <path stroke="none" fill="none"/>
  </svg>`;

  it("extracts fills, strokes, and the background", () => {
    const got = readSvgChart(svg);
    expect(got.background).toBe("#ffffff");
    expect(got.fills).toEqual(["#2456a4", "#b03a2e"]);
    expect(got.strokes).toEqual(["#111111"]);
    expect(got.colors).toEqual(["#2456a4", "#b03a2e"]);
  });

  it("reads class fills, a viewBox-sized backdrop, and keeps alpha off text and grid lines", () => {
    const chart = `<svg viewBox="0 0 200 100" width="200" height="100">
      <style>.a { fill: #2456a4 } .b { fill: rgba(176, 58, 46, 0.5) }</style>
      <rect width="200" height="100" fill="#111111"/>
      <g class="grid"><line x1="0" y1="0" x2="200" y2="0" stroke="#cccccc" stroke-width="1"/></g>
      <rect class="a" width="20" height="40"/>
      <rect class="b" width="20" height="40"/>
      <text fill="#ffffff">1</text>
    </svg>`;
    const got = readSvgChart(chart);
    expect(got.background).toBe("#111111");
    expect(got.fills[0]).toBe("#2456a4");
    expect(got.fills[1]).toMatch(/^#b03a2e[0-9a-f]{2}$/);
    expect(got.colors.join(" ")).not.toContain("#ffffff");
    expect(got.strokes).not.toContain("#cccccc");
  });

  it("draws a strip that names grayscale", () => {
    const r = audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" });
    const strip = renderStrip(r);
    expect(strip).toContain("<svg");
    expect(strip).toContain("grayscale");
    expect(strip).toContain("#2456a4");
    expect(strip.match(/<svg/g)).toHaveLength(1);
  });

  it("stacks themes in one SVG and paints a dark theme on its background", () => {
    const light = audit({ colors: ["#2456A4"], background: "#ffffff" });
    const dark = audit({ colors: ["#8ab4ff"], background: "#111318" });
    const strip = renderStrip({ verdict: "pass", themes: { light, dark } });
    expect(strip.match(/<svg/g)).toHaveLength(1);
    expect(strip).toContain('fill="#111318"');
    expect(strip).toContain('fill="#ffffff"');
  });
});

describe("APCA, grid, and labels", () => {
  it("gives black-on-white a positive Lc and white-on-black a negative one", () => {
    const black = { r: 0, g: 0, b: 0 };
    const white = { r: 1, g: 1, b: 1 };
    expect(apcaContrast(black, white)).toBeGreaterThan(100);
    expect(apcaContrast(white, black)).toBeLessThan(-100);
  });

  it("checks a series against a gridline", () => {
    const r = audit({ colors: ["#808080", "#2456A4"], background: "#fff", grid: "#808080" });
    expect(r.findings.some((f) => f.check === "grid")).toBe(true);
  });

  it("checks a label sitting on a mark at the text floor", () => {
    const r = audit({ colors: ["#F0E442"], background: "#fff", label: "#ffffff", floors: { minContrast: 1 } });
    expect(r.findings.some((f) => f.check === "label-contrast" && f.level === "fail")).toBe(true);
  });
});

describe("suggestions", () => {
  it("does not move a locked slot, and gives identical slots different colors", () => {
    const locked = audit({
      colors: ["#F0E442", "#0072B2"],
      background: "#fff",
      locked: [0],
    });
    expect(locked.suggestions.some((s) => s.slot === 0)).toBe(false);

    const twins = audit({
      colors: ["#E69F00", "#E69F00"],
      background: "#fff",
      floors: { minContrast: 1 },
    });
    expect(twins.verdict).toBe("fail");
    const next = ["#E69F00", "#E69F00"];
    for (const s of twins.suggestions) if (s.to) next[s.slot] = s.to;
    const again = audit({ colors: next, background: "#fff", floors: { minContrast: 1 } });
    expect(again.findings.some((f) => f.level === "fail" && f.check === "separation")).toBe(false);
  });

  it("separates three copies of one blue when every suggestion is applied", () => {
    const colors = ["#1f77b4", "#1f77b4", "#1f77b4"];
    const r = audit({ colors, background: "#fff", floors: { minContrast: 0 } });
    const next = [...colors];
    for (const s of r.suggestions) if (s.to) next[s.slot] = s.to;
    const again = audit({ colors: next, background: "#fff", floors: { minContrast: 0 } });
    expect(again.findings.some((f) => f.level === "fail" && f.check === "separation")).toBe(false);
  });

  it("does not turn Okabe yellow into olive", () => {
    const r = audit({
      colors: ["#F0E442", "#0072B2"],
      background: "#fff",
      chart: { marks: "line" },
    });
    const yellow = r.suggestions.find((s) => s.slot === 0);
    expect(yellow).toBeTruthy();
    expect(yellow!.to).not.toBe("#a69600");
    if (yellow!.to) {
      const hue = yellow!.deltaH;
      expect(Math.abs(hue)).toBeLessThan(25);
      expect(yellow!.deltaC).toBeGreaterThan(-0.05);
    } else {
      expect(yellow!.note).toMatch(/label|outline|stroke/i);
    }
  });

  it("suggests a fix for a translucent color", () => {
    const r = audit({ colors: ["rgba(240, 180, 40, 0.45)", "#2456A4"], background: "#fff", chart: { marks: "line" } });
    const s = r.suggestions.find((x) => x.slot === 0);
    expect(r.findings.some((f) => f.level === "fail" && f.slots.includes(0)), r.failures.join(" | ")).toBe(true);
    expect(s, r.failures.join(" | ")).toBeTruthy();
    expect(s!.to!.length).toBeGreaterThan(7);
  });
});

describe("wide gamut", () => {
  it("gates on the sRGB mapping and keeps the specified distance as a note", () => {
    const r = audit({
      colors: ["color(display-p3 1 0 0)", "oklch(0.6 0.35 30)"],
      background: "#fff",
      floors: { minContrast: 0 },
    });
    expect(r.colors[0]!.hex).not.toBe(r.colors[1]!.hex);
    const normal = r.perVision.find((v) => v.mode === "normal")!;
    expect(normal.minDeltaE).toBeCloseTo(1.77, 1);
    expect(normal.specifiedMinDeltaE).toBeCloseTo(7.03, 1);
    expect(r.findings.filter((f) => f.check === "gamut").every((f) => f.level === "info")).toBe(true);
    expect(r.warnings.filter((w) => w.startsWith("gamut"))).toEqual([]);
  });

  it("does not flag an oklch spelling of sRGB red", () => {
    const c = parseColor("oklch(62.8% 0.2577 29.23)")!;
    expect(c.outOfGamut).toBeUndefined();
    expect(c.hex).toBe("#ff0000");
  });
});

describe("config accepts the v2 keys", () => {
  it("validates chart, gray, and svg", () => {
    const raw = {
      svg: "chart.svg",
      background: "#fff",
      gray: "print",
      chart: { marks: "bar", labeled: true },
      grid: "#ccc",
      label: "#111",
      locked: [0],
      scheme: "dark",
    };
    expect(validateConfig(raw, "c.json").gray).toBe("print");
    expect(resolveConfig(validateConfig({ categorical: ["light-dark(#ffffff, #000000)"], background: "#111", scheme: "dark" }, "c.json"), "/tmp").colors[0]).toBe("#000000");
  });
});
