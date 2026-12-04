import { describe, expect, it } from "vitest";
import { LAUT_BELEG, lautBelegAus, lautBelegGelesen } from "./laut-beleg.ts";

describe("Werte laut Beleg aus der Auslesung (#1975)", () => {
  it("hält Gesamt und Steuer je Satz fest und liest sie wieder", () => {
    const gespeichert = {
      [LAUT_BELEG]: lautBelegAus({
        amounts: [
          { taxRate: 1900, tax: 733 },
          { taxRate: 700, tax: 70 },
        ],
        statedGross: 5_673,
      }),
    };
    expect(lautBelegGelesen(JSON.parse(JSON.stringify(gespeichert)))).toEqual({ gesamt: 5_673, steuer: { 1900: 733, 700: 70 } });
  });

  it("ohne Gesamt auf dem Beleg nur die Steuer", () => {
    expect(lautBelegAus({ amounts: [{ taxRate: 1900, tax: 190 }] })).toEqual({ gesamt: null, steuer: { 1900: 190 } });
  });

  it("ältere Auslesung oder fremde Form: nichts", () => {
    expect(lautBelegGelesen(null)).toBeNull();
    expect(lautBelegGelesen({ brutto: "45.90" })).toBeNull();
    expect(lautBelegGelesen({ [LAUT_BELEG]: { gesamt: "45,90", steuer: {} } })).toBeNull();
    expect(lautBelegGelesen({ [LAUT_BELEG]: { gesamt: 100, steuer: { 1900: "7,33", x: 1 } } })).toEqual({ gesamt: 100, steuer: {} });
  });
});
