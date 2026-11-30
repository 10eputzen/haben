import { describe, expect, it } from "vitest";
import { freierSatz, type Rate } from "./-beleg-zeile.ts";

const zeilen = (...saetze: Rate[]) => saetze.map((taxRate) => ({ taxRate }));

// „+ Steuersatz“ fehlt, sobald jeder Satz eine Zeile hat; die Bedingung fragt die Sätze ab, nicht die Zahl der Zeilen (#2233)
describe("freier Steuersatz für „+ Steuersatz“ (#2233)", () => {
  it("nimmt den ersten Satz ohne Zeile, in der Folge 19 %, 7 %, 0 %", () => {
    expect(freierSatz(zeilen(1900), false)).toBe(700);
    expect(freierSatz(zeilen(700), false)).toBe(1900);
    expect(freierSatz(zeilen(1900, 700), false)).toBe(0);
  });

  it("keiner, wenn 19 %, 7 % und 0 % je eine Zeile haben", () => {
    expect(freierSatz(zeilen(1900, 700, 0), false)).toBeUndefined();
  });

  it("zählt die Sätze, nicht die Zeilen: Zwei Zeilen mit 19 % lassen 0 % frei", () => {
    expect(freierSatz(zeilen(1900, 1900, 700), false)).toBe(0);
  });

  it("bei § 13b und innergemeinschaftlichem Erwerb gibt es keine 0 %: mit 19 % und 7 % ist keiner frei", () => {
    expect(freierSatz(zeilen(1900, 700), true)).toBeUndefined();
    expect(freierSatz(zeilen(700), true)).toBe(1900);
  });
});
