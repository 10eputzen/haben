import { describe, expect, it } from "vitest";
import { naheJahre } from "./jahre.ts";

describe("naheJahre", () => {
  it("nennt das laufende Jahr und die zwei davor, neuestes zuerst", () => {
    expect(naheJahre(2026, 2026)).toEqual([2026, 2025, 2024]);
  });

  it("nimmt ein gezeigtes Jahr außerhalb dazu, auch ein künftiges", () => {
    expect(naheJahre(2019, 2026)).toEqual([2026, 2025, 2024, 2019]);
    expect(naheJahre(2027, 2026)).toEqual([2027, 2026, 2025, 2024]);
  });
});
