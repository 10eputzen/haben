import { describe, expect, it } from "vitest";
import { freierSatz, splitCustomRateAllowed, type Rate } from "./-beleg-zeile.ts";

const zeilen = (...saetze: Rate[]) => saetze.map((taxRate) => ({ taxRate }));
const preset = (rate: Rate) => ({ rate, custom: false });
const DATE_2026 = "2026-11-20";
const inEuro = { reverseCharge: false, foreign: false, date: DATE_2026 };

// „+ Steuersatz“ fehlt, sobald jede Vorgabe eine Zeile hat und dazu ein eigener Satz da ist oder keiner gehen kann; die
// Bedingung fragt die Sätze ab, nicht die Zahl der Zeilen (#2233, #696)
describe("freier Steuersatz für „+ Steuersatz“ (#2233)", () => {
  it("nimmt die erste Vorgabe ohne Zeile, in der Folge 19 %, 7 %, 0 %", () => {
    expect(freierSatz(zeilen(1900), inEuro)).toEqual(preset(700));
    expect(freierSatz(zeilen(700), inEuro)).toEqual(preset(1900));
    expect(freierSatz(zeilen(1900, 700), inEuro)).toEqual(preset(0));
  });

  it("zählt die Sätze, nicht die Zeilen: Zwei Zeilen mit 19 % lassen 0 % frei", () => {
    expect(freierSatz(zeilen(1900, 1900, 700), inEuro)).toEqual(preset(0));
  });

  it("bei § 13b und innergemeinschaftlichem Erwerb gibt es keine 0 % und keinen eigenen Satz: mit 19 % und 7 % ist keiner frei", () => {
    const rc = { ...inEuro, reverseCharge: true };
    expect(freierSatz(zeilen(1900, 700), rc)).toBeUndefined();
    expect(freierSatz(zeilen(700), rc)).toEqual(preset(1900));
  });

  it("nimmt im 2. Halbjahr 2020 die Vorgaben 16 % und 5 %", () => {
    expect(freierSatz(zeilen(1600), { ...inEuro, date: "2020-11-10" })).toEqual(preset(500));
  });
});

// #696: jede Vorgabe einmal und dazu höchstens ein eigener Satz, etwa 19, 7 und 0 % plus 7,8 % eines Land- oder Forstwirts
describe("Zeile für einen eigenen Satz (#696)", () => {
  it("haben 19 %, 7 % und 0 % je eine Zeile, gibt es eine vierte für einen eigenen Satz", () => {
    expect(freierSatz(zeilen(1900, 700, 0), inEuro)).toEqual({ rate: 1900, custom: true });
  });

  it("keine weitere, wenn der eigene Satz schon da ist", () => {
    expect(freierSatz(zeilen(1900, 700, 0, 780), inEuro)).toBeUndefined();
  });

  it("ein eigener Satz zählt auch, solange noch eine Vorgabe frei ist: Danach kommt nur sie", () => {
    expect(freierSatz(zeilen(1900, 780), inEuro)).toEqual(preset(700));
    expect(freierSatz(zeilen(1900, 700, 780), inEuro)).toEqual(preset(0));
  });

  it("16 % nach 2020 ist ein eigener Satz", () => {
    expect(freierSatz(zeilen(1900, 700, 0, 1600), inEuro)).toBeUndefined();
  });

  it("keine Zeile für einen eigenen Satz in fremder Währung", () => {
    expect(freierSatz(zeilen(1900, 700, 0), { ...inEuro, foreign: true })).toBeUndefined();
  });
});

describe("§ 13b im 2. Halbjahr 2020 (#696)", () => {
  it("bleibt bei 19 % und 7 %", () => {
    expect(freierSatz(zeilen(1900), { ...inEuro, reverseCharge: true, date: "2020-11-10" })).toEqual(preset(700));
  });
});

// Aufteilung (#696): Ein eigener Satz kommt aus den Beträgen; hat der Beleg schon einen, tippt man in der Aufteilung keinen weiteren
describe("eigener Satz in der Aufteilung", () => {
  it("frei, solange die Beträge keinen eigenen Satz haben", () => {
    expect(splitCustomRateAllowed(zeilen(1900, 700), inEuro)).toBe(true);
  });
  it("kein weiterer, wenn die Beträge schon 7,8 % haben", () => {
    expect(splitCustomRateAllowed(zeilen(1900, 780), inEuro)).toBe(false);
  });
  it("keiner bei § 13b und in fremder Währung", () => {
    expect(splitCustomRateAllowed(zeilen(1900), { ...inEuro, reverseCharge: true })).toBe(false);
    expect(splitCustomRateAllowed(zeilen(1900), { ...inEuro, foreign: true })).toBe(false);
  });
});
