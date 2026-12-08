import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { CONFIG_KEYS } from "../src/config.js";
import { FLOOR_PRESETS } from "../src/engine/audit.js";
import { proposeConfig } from "../src/init.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const schema = JSON.parse(readFileSync(root + "chartaudit.schema.json", "utf8"));
const pkg = JSON.parse(readFileSync(root + "package.json", "utf8"));
const validate = new Ajv2020({ strict: true, strictRequired: false, allErrors: true }).compile(schema);
const ok = (v: unknown) => validate(v) === true;

describe("config JSON Schema", () => {
  it("names exactly the keys the loader accepts", () => {
    expect(Object.keys(schema.properties).sort()).toEqual([...CONFIG_KEYS, "themes"].sort());
    expect(Object.keys(schema.$defs.theme.properties).sort()).toEqual([...CONFIG_KEYS].sort());
    expect(Object.keys(schema.$defs.floors.properties).sort()).toEqual(Object.keys(FLOOR_PRESETS.perceptual).sort());
  });
  it("describes every key and floor", () => {
    for (const k of CONFIG_KEYS) expect(schema.$defs[k].description, k).toBeTruthy();
    for (const [k, v] of Object.entries(schema.$defs.floors.properties)) expect((v as { description?: string }).description, k).toBeTruthy();
  });
  it("accepts every fixture config and what init writes", () => {
    for (const f of ["ci-config.json", "themes-config.json"]) {
      const v = JSON.parse(readFileSync(root + "test/fixtures/" + f, "utf8"));
      expect(ok(v), `${f}: ${JSON.stringify(validate.errors)}`).toBe(true);
    }
    expect(ok(proposeConfig(":root { --bg: #fff; --chart-1: #000; }", "t.css"))).toBe(true);
  });
  it("rejects what the loader rejects", () => {
    const base = { categorical: ["#000"], background: "#fff" };
    expect(ok({ ...base, categorcal: ["#000"] })).toBe(false);
    expect(ok({ ...base, mode: "loose" })).toBe(false);
    expect(ok({ ...base, floors: { minContrast: -1 } })).toBe(false);
    expect(ok({ ...base, floors: { minContrst: 3 } })).toBe(false);
    expect(ok({ categorical: ["#000"] })).toBe(false);
    expect(ok({ ...base, categorical: [] })).toBe(false);
    expect(ok({ ...base, themes: {} })).toBe(false);
    expect(ok({ ...base, themes: { dark: { themes: {} } } })).toBe(false);
  });
  it("takes a ramp in place of categorical, and nothing in place of both", () => {
    expect(ok({ sequential: ["#eee", "#333"], background: "#fff" })).toBe(true);
    expect(ok({ diverging: ["#00f", "#fff", "#f80"], background: "#fff" })).toBe(true);
    expect(ok({ diverging: ["#00f", "#f80"], background: "#fff" })).toBe(false);
    expect(ok({ background: "#fff" })).toBe(false);
  });
  it("lets themes supply what the base leaves out", () => {
    expect(ok({ tokens: "t.css", themes: { light: { categorical: ["--c1"], background: "--bg" } } })).toBe(true);
  });
  it("ships in the package", () => {
    expect(pkg.files).toContain("chartaudit.schema.json");
  });
});
