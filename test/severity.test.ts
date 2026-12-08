import { describe, it, expect } from "vitest";
import { audit } from "../src/engine/audit.js";
import { renderText } from "../src/report/text.js";
import { renderMarkdown } from "../src/report/markdown.js";

const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
// Found by search over seeded random pairs with the 1.0 engine.
// Protan: clears the floor at dichromacy (ΔE 2.03), falls to 1.77 at 0.9.
const PROTAN_FLIP = { colors: ["#cc3c37", "#786240"], background: "#ffffff", floors: { minContrast: 0 } };
// Tritan: Brettel at 1.0 gives ΔE 4.48; Machado's 0.9 row gives 1.98.
const TRITAN_INFO = { colors: ["#ea5522", "#fb6331"], background: "#ffffff", floors: { minContrast: 0 } };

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
  it("from 1.0, a milder protan form below the floor fails the audit and says which severity", () => {
    const r = audit(PROTAN_FLIP);
    expect(r.perVision.find((v) => v.mode === "protan")!.pass).toBe(true);
    expect(r.verdict).toBe("fail");
    const f = r.findings.find((x) => x.severity !== undefined)!;
    expect(f).toMatchObject({ check: "separation", vision: "protan", severity: 0.9, slots: [0, 1] });
    expect(f.message).toBe("protan (milder, severity 0.9): slots 1 and 2 are ΔE 1.77 apart (floor 2).");
  });
  it("a milder tritan form is reported, never decisive, and the reports say why", () => {
    const r = audit(TRITAN_INFO);
    expect(r.verdict).toBe("pass");
    expect(r.severity.find((s) => s.mode === "tritan")).toMatchObject({ worstSeverity: 0.9, belowFloor: true });
    expect(renderText(r)).toContain("tritan at severity 0.9: slots 1 ↔ 2 are ΔE 1.98 apart, below the floor of 2. Information only: Machado's tritan is an approximation.");
    expect(renderMarkdown(r)).toContain("Milder tritan (severity 0.9, Machado 2009): slots 1 and 2 are ΔE 1.98 apart, below the floor of 2. Information only: Machado's tritan is an approximation.");
  });
  it("Tableau 10 gains no finding from the milder forms: its worst is dichromacy", () => {
    const r = audit({ colors: TABLEAU10, background: "#fff" });
    expect(r.findings.filter((f) => f.severity !== undefined)).toEqual([]);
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
