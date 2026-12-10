import { describe, expect, it } from "vitest";
import { aenderePosition, neuePosition } from "./-beleg-positionen.ts";
import { knopfInhalt } from "./-beleg-positionen-handy.tsx";
import { neuerAnteil } from "./-beleg-privatanteil.ts";
import type { Detail } from "./-beleg-vorschau.tsx";
import type { DocumentFormState } from "./-beleg-zustand.ts";

const daten = { categories: [], ownAccounts: [], kostenstellen: [], entnahme: null } as unknown as Detail;

describe("Knopf einer Position am Handy (#1975)", () => {
  it("ein eingegebener Privatbetrag steht wie im Feld, auch in Fremdwährung ohne eigene Steuer", () => {
    const f = { basis: "brutto", reverseCharge: false, foreign: true, currencyCode: "USD" } as unknown as DocumentFormState;
    const kauf = aenderePosition({ ...neuePosition([], 1900), category: "buero" }, { betrag: "34,99" }, "brutto");
    // Gespeichert: 12,61 USD netto ohne eigene Steuer; netto plus 19 % wären 15,01 USD, das Feld zeigt den Betrag von damals
    const anteil = { ...neuerAnteil(kauf.key, 9001, "", 1900), privatBetrag: "15,00", fest: { net: 1_261, tax: null } };
    expect(knopfInhalt(f, daten, kauf, anteil).privatBetrag).toBe("15,00 USD");
  });
});
