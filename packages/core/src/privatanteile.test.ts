import { describe, expect, it } from "vitest";
import { privatanteilInProzent } from "./privatanteile.ts";

// Rückrechnung des Privatanteils (#2274, aus #2275); die Regel des Abspaltens steht in bruttoAnteile (#2303)

describe("privatanteilInProzent (#2274)", () => {
  it("Telefon 34,99 € zu 40 %: 14,00 € Entnahme mit 2,24 € Steuer ergeben 40 (B2, #2303)", () => {
    expect(privatanteilInProzent({ net: 2_940, tax: 559 }, { net: 1_176, tax: 224 })).toBe(40);
  });

  it("gibt null, wenn die Beträge nicht aus einem ganzen Prozentsatz kommen", () => {
    // 13,99 € (11,76 € + 2,23 €) ist die alte Netto-Rundung, nicht B2
    expect(privatanteilInProzent({ net: 2_940, tax: 559 }, { net: 1_176, tax: 223 })).toBeNull();
    // 0,5 % ist kein ganzer Prozentsatz
    expect(privatanteilInProzent({ net: 3_378, tax: 642 }, { net: 17, tax: 3 })).toBeNull();
  });

  it("keine Entnahme ist 0, eine ganz private Position und 0 brutto haben keinen Wert", () => {
    expect(privatanteilInProzent({ net: 1_000, tax: 190 }, { net: 0, tax: 0 })).toBe(0);
    expect(privatanteilInProzent({ net: 1_000, tax: 190 }, { net: 1_000, tax: 190 })).toBeNull();
    expect(privatanteilInProzent({ net: 0, tax: 0 }, { net: 100, tax: 19 })).toBeNull();
  });

  it("findet den Prozentsatz auch, wenn der Quotient am Brutto daneben liegt (58 + 11 Cent zu 40 %)", () => {
    // 40 % nach B2: 0,28 € privat, davon 0,04 € Steuer; 0,28 / 0,69 sind gerundet 41 %
    expect(privatanteilInProzent({ net: 58, tax: 11 }, { net: 24, tax: 4 })).toBe(40);
  });

  it("nurNetto: In Fremdwährung zählt das Netto, die Steuer verteilt Haben erst mit dem Kurs", () => {
    expect(privatanteilInProzent({ net: 2_940, tax: 559 }, { net: 1_176, tax: 223 })).toBeNull();
    expect(privatanteilInProzent({ net: 2_940, tax: 559 }, { net: 1_176, tax: 223 }, true)).toBe(40);
  });

  it("rechnet eine Gutschrift gespiegelt zurück", () => {
    expect(privatanteilInProzent({ net: -2_940, tax: -559 }, { net: -1_176, tax: -224 })).toBe(40);
  });
});
