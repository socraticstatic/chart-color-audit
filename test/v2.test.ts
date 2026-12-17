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

  it("reads Tailwind v4 @theme and init can see those chart variables", () => {
    const css = `@theme {\n  --color-chart-1: #2456a4;\n  --color-chart-2: #b03a2e;\n  --color-background: #ffffff;\n}\n`;
    expect(readCssVars(css).vars["--color-chart-1"]).toBe("#2456a4");
    const proposed = proposeConfig(css, "src/app.css");
    expect(proposed.categorical).toEqual(["--color-chart-1", "--color-chart-2"]);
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

  it("draws a strip that names grayscale", () => {
    const r = audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" });
    const strip = renderStrip(r);
    expect(strip).toContain("<svg");
    expect(strip).toContain("grayscale");
    expect(strip).toContain("#2456a4");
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
    const targets = twins.suggestions.map((s) => s.to);
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets.every((t) => t !== "#e69f00")).toBe(true);
  });

  it("suggests a fix for a translucent color", () => {
    const r = audit({ colors: ["rgba(240, 180, 40, 0.45)", "#2456A4"], background: "#fff" });
    const s = r.suggestions.find((x) => x.slot === 0);
    expect(r.findings.some((f) => f.level === "fail" && f.slots.includes(0)), r.failures.join(" | ")).toBe(true);
    expect(s, r.failures.join(" | ")).toBeTruthy();
    expect(s!.to.length).toBeGreaterThan(7);
  });
});

describe("wide gamut does not collapse to one hex", () => {
  it("warns and keeps the true distance", () => {
    const r = audit({
      colors: ["color(display-p3 1 0 0)", "oklch(0.6 0.35 30)"],
      background: "#fff",
      floors: { minContrast: 0 },
    });
    expect(r.colors[0]!.hex).not.toBe(r.colors[1]!.hex);
    expect(r.perVision.find((v) => v.mode === "normal")!.minDeltaE).toBeCloseTo(7.03, 1);
    expect(r.findings.filter((f) => f.check === "gamut")).toHaveLength(2);
    expect(r.findings.filter((f) => f.check === "gamut").every((f) => f.level === "warn")).toBe(true);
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
