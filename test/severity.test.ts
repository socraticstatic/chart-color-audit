import { describe, it, expect } from "vitest";
import { audit } from "../src/engine/audit.js";
import { renderText } from "../src/report/text.js";
import { renderMarkdown } from "../src/report/markdown.js";

const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
// Found by search over seeded random pairs: clears the tritan floor at 1.0
// (ΔE 2.29) and falls below it at severity 0.8 (ΔE 1.26).
const FLIP = { colors: ["#fe0d4c", "#f65409"], background: "#ffffff", floors: { minContrast: 0 } };

describe("milder severities", () => {
  it("reports one entry per CVD type", () => {
    expect(audit({ colors: TABLEAU10, background: "#fff" }).severity.map((s) => s.mode)).toEqual(["deutan", "protan", "tritan"]);
  });
  it("Tableau 10's deutan worst case is dichromacy itself", () => {
    const d = audit({ colors: TABLEAU10, background: "#fff" }).severity[0]!;
    expect(d.worstSeverity).toBe(1);
    expect(d.minDeltaE).toBeCloseTo(0.66, 2);
    expect(d.closestPair).toEqual([2, 4]);
  });
  it("a milder severity below the floor is reported and leaves the verdict alone", () => {
    const r = audit(FLIP);
    expect(r.verdict).toBe("pass");
    const t = r.severity.find((s) => s.mode === "tritan")!;
    expect(t).toMatchObject({ worstSeverity: 0.8, closestPair: [0, 1], floor: 2, belowFloor: true });
    expect(t.minDeltaE).toBeCloseTo(1.26, 2);
    expect(r.findings).toEqual([]);
  });
  it("the text and Markdown reports say so, as information", () => {
    const r = audit(FLIP);
    expect(renderText(r)).toContain("tritan at severity 0.8: slots 1 ↔ 2 are ΔE 1.26 apart, below the floor of 2. Information only: the verdict uses 1.0.");
    expect(renderMarkdown(r)).toContain("Milder tritan (severity 0.8, Machado 2009): slots 1 and 2 are ΔE 1.26 apart, below the floor of 2. Information only.");
  });
  it("says nothing when the milder forms clear the floor", () => {
    const r = audit({ colors: ["#2456A4", "#B03A2E"], background: "#fff" });
    expect(r.severity.every((s) => !s.belowFloor)).toBe(true);
    expect(renderText(r)).not.toContain("severity");
  });
  it("a single color has nothing to compare", () => {
    const s = audit({ colors: ["#000"], background: "#fff" }).severity[0]!;
    expect(s).toMatchObject({ minDeltaE: Infinity, closestPair: null, belowFloor: false });
  });
});
