import { describe, expect, it } from "vitest";
import { heroSvg } from "../scripts/hero.js";

describe("the README's lead image", () => {
  it("is what the engine draws today", async () => {
    await expect(heroSvg()).toMatchFileSnapshot("../docs/hero.svg");
  });
});
