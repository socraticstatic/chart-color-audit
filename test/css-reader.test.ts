import { describe, it, expect } from "vitest";
import { readCssVars } from "../src/parsers/css.js";

describe("readCssVars", () => {
  it("skips a :root inside @media and says where", () => {
    const r = readCssVars(
      ":root { --bg: #ffffff; }\n@media (prefers-color-scheme: dark) {\n  :root { --bg: #0b0b0b; }\n}"
    );
    expect(r.vars["--bg"]).toBe("#ffffff");
    expect(r.skipped).toEqual([{ atRule: "@media (prefers-color-scheme: dark)", line: 3 }]);
  });

  it("skips @supports and @container the same way", () => {
    const r = readCssVars(
      "@supports (color: oklch(0 0 0)) { :root { --a: #111; } }\n@container (min-width: 1px) { :root { --a: #222; } }"
    );
    expect(r.vars["--a"]).toBeUndefined();
    expect(r.skipped.map((s) => s.atRule)).toEqual([
      "@supports (color: oklch(0 0 0))",
      "@container (min-width: 1px)",
    ]);
  });

  it("reads through @layer", () => {
    const r = readCssVars("@layer base { :root { --a: #111; } }");
    expect(r.vars["--a"]).toBe("#111");
    expect(r.skipped).toEqual([]);
  });

  it("a nested rule inside :root does not override it", () => {
    expect(readCssVars(":root { --a: #fff; &.dark { --a: #000; } .x { --a: #222 } }").vars["--a"]).toBe("#fff");
  });

  it("strings, url() and comments holding braces or semicolons do not desync it", () => {
    const r = readCssVars(
      ':root {\n  --font: "a;b{c}";\n  --img: url("data:image/svg+xml;utf8,<svg>{}</svg>");\n  /* } stray { */\n  --a: #123456;\n}'
    );
    expect(r.vars["--font"]).toBe('"a;b{c}"');
    expect(r.vars["--a"]).toBe("#123456");
  });

  it("records the winning declaration's line, LF and CRLF alike", () => {
    const lf = ":root {\n  --a: #111;\n}\n:root { --a: #222; }";
    expect(readCssVars(lf).lines["--a"]).toBe(4);
    expect(readCssVars(lf.replace(/\n/g, "\r\n")).lines["--a"]).toBe(4);
  });

  it("matches a selector in a list split across lines", () => {
    expect(readCssVars(":root,\n.light {\n  --a: #111 }", ".light").vars["--a"]).toBe("#111");
  });
});
