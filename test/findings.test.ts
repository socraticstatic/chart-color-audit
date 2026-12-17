import { describe, it, expect } from "vitest";
import { audit } from "../src/engine/audit.js";

const TABLEAU10 = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];

describe("structured findings", () => {
  it("one finding per failure, same order, same words", () => {
    const r = audit({ colors: TABLEAU10, background: "#fff" });
    expect(r.findings.filter((f) => f.level === "fail").map((f) => f.message)).toEqual(r.failures);
    expect(r.findings.filter((f) => f.level === "warn").map((f) => f.message)).toEqual(r.warnings);
  });

  it("a separation finding names its vision and every slot in its failing pairs", () => {
    const r = audit({ colors: TABLEAU10, background: "#fff" });
    const deutan = r.findings.find((f) => f.check === "separation" && f.vision === "deutan")!;
    const want = [...new Set(r.perVision.find((v) => v.mode === "deutan")!.failingPairs.flatMap((p) => p.pair))].sort((a, b) => a - b);
    expect(deutan.slots).toEqual(want);
  });

  it("contrast, semantic and text findings say what they are about", () => {
    const r = audit({
      colors: ["#f28e2b", "#2456a4"],
      background: "#fff",
      semanticRoles: { faint: "#eeeeee" },
      textRoles: { label: "#999999" },
    });
    expect(r.findings.find((f) => f.check === "contrast")!.slots).toEqual([0]);
    expect(r.findings.find((f) => f.check === "semantic")!.role).toBe("faint");
    expect(r.findings.find((f) => f.check === "text")!.role).toBe("label");
  });

  it("series-to-series findings carry their slots", () => {
    const r = audit({ colors: ["#2456a4", "#b03a2e"], background: "#fff", floors: { minPairContrast: 3 } });
    const f = r.findings.find((x) => x.check === "pair-contrast")!;
    expect(f.slots).toEqual([0, 1]);
  });
});
