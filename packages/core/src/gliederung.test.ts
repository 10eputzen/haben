import { describe, expect, it } from "vitest";
import { zwischensummen } from "./zwischensumme.ts";

const zeile = (betrag: number, subtotalAfter = false, optional = false) => ({ betrag, subtotalAfter, optional });

describe("Zwischensummen (#2084)", () => {
  it("summiert seit der ersten Position und nach einer Zwischensumme von vorn", () => {
    const lines = [zeile(80_000), zeile(108_000), zeile(100_000, true), zeile(45_000, true), zeile(1_000)];
    expect(zwischensummen(lines, (l) => l.betrag)).toEqual([null, null, 288_000, 45_000, null]);
  });

  it("lässt Positionen aus, die nicht zählen", () => {
    const lines = [zeile(80_000), zeile(108_000, false, true), zeile(100_000, true, true)];
    expect(
      zwischensummen(
        lines,
        (l) => l.betrag,
        (l) => !l.optional,
      ),
    ).toEqual([null, null, 80_000]);
  });

  it("rechnet mit negativen Beträgen (Storno, Korrektur)", () => {
    expect(zwischensummen([zeile(-80_000), zeile(-20_000, true)], (l) => l.betrag)).toEqual([null, -100_000]);
  });

  it("gibt ohne Zwischensumme nur null", () => {
    expect(zwischensummen([zeile(1), zeile(2)], (l) => l.betrag)).toEqual([null, null]);
  });
});
