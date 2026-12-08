import { describe, expect, it } from "vitest";
import { plzOrteAusZeilen } from "./erzeugen.ts";

/**
 * Beispiele aus DE.txt: gewöhnliche Zeilen, eine Dublette, eine Behörde ohne Genauigkeit unter einer PLZ mit Genauigkeit,
 * Potsdam ohne Genauigkeit (keine andere Zeile für die PLZ), dazu eine Behörde unter derselben PLZ, und eine zu kurze Zeile
 */
const zeilen = [
  "DE\t93047\tRegensburg\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t49.0\t12.1\t4",
  "DE\t93047\tRegensburg\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t49.01\t12.11\t4",
  "DE\t93047\tUniversität\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t48.9994\t12.0937\t",
  "DE\t80331\tMünchen\tBavaria\tBY\tUpper Bavaria\t091\tKreisfreie Stadt München\t09162\t48.1345\t11.571\t4",
  "DE\t01945\tGuteborn\tBrandenburg\tBB\t\t00\tLandkreis Oberspreewald-Lausitz\t12066\t51.4167\t13.9333\t4",
  "DE\t01945\tGrünewald\tBrandenburg\tBB\t\t00\tLandkreis Oberspreewald-Lausitz\t12066\t51.4\t14\t4",
  "DE\t14467\tPotsdam\tBrandenburg\tBB\t\t00\tKreisfreie Stadt Potsdam\t12054\t52.403\t13.0626\t",
  "DE\t14467\tFinanzamt Potsdam\tBrandenburg\tBB\t\t00\tKreisfreie Stadt Potsdam\t12054\t52.4\t13.06\t",
  "zu kurz",
];

describe("plzOrteAusZeilen", () => {
  it("nimmt Orte mit Genauigkeit, ohne Genauigkeit nur, wo sonst nichts steht, ohne Firmen und Behörden, und sortiert", () => {
    expect(plzOrteAusZeilen(zeilen)).toEqual({
      "01945": ["Grünewald", "Guteborn"],
      "14467": ["Potsdam"],
      "80331": ["München"],
      "93047": ["Regensburg"],
    });
  });

  it("gibt für keine Zeilen ein leeres Objekt", () => {
    expect(plzOrteAusZeilen([])).toEqual({});
  });
});
