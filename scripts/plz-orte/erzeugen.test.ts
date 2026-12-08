import { describe, expect, it } from "vitest";
import { plzOrteAusZeilen } from "./erzeugen.ts";

/**
 * Beispiele aus DE.txt: gewöhnliche Zeilen, eine Dublette, eine Behörde unter einer PLZ mit Genauigkeit, Potsdam ohne
 * Genauigkeit (steht so auch unter 14469), eine Firma ohne Genauigkeit, eine PLZ nur mit einem Ortsteil im gleichnamigen
 * Ort, eine falsch kodierte Zeile und eine zu kurze Zeile
 */
const zeilen = [
  "DE\t93047\tRegensburg\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t49.0\t12.1\t4",
  "DE\t93047\tRegensburg\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t49.01\t12.11\t4",
  "DE\t93047\tUniversität\tBavaria\tBY\tUpper Palatinate\t093\tKreisfreie Stadt Regensburg\t09362\t48.9994\t12.0937\t",
  "DE\t80331\tMünchen\tBavaria\tBY\tUpper Bavaria\t091\tKreisfreie Stadt München\t09162\t48.1345\t11.571\t4",
  "DE\t01945\tGuteborn\tBrandenburg\tBB\t\t00\tLandkreis Oberspreewald-Lausitz\t12066\t51.4167\t13.9333\t4",
  "DE\t01945\tGrünewald\tBrandenburg\tBB\t\t00\tLandkreis Oberspreewald-Lausitz\t12066\t51.4\t14\t4",
  "DE\t14469\tPotsdam\tBrandenburg\tBB\t\t00\tKreisfreie Stadt Potsdam\t12054\t52.41\t13.03\t4",
  "DE\t14467\tPotsdam\tBrandenburg\tBB\t\t00\tKreisfreie Stadt Potsdam\t12054\t52.403\t13.0626\t",
  "DE\t14467\tFinanzamt Potsdam\tBrandenburg\tBB\t\t00\tKreisfreie Stadt Potsdam\t12054\t52.4\t13.06\t",
  "DE\t15344\tRehfelde\tBrandenburg\tBB\t\t00\tLandkreis Märkisch-Oderland\t12064\t52.53\t13.9\t4",
  "DE\t15345\tRehfelde Rehfelde\tBrandenburg\tBB\t\t00\tLandkreis Märkisch-Oderland\t12064\t52.53\t13.93\t",
  "DE\t50667\tKöln\tNorth Rhine-Westphalia\tNW\tCologne\t053\tKöln, Stadt\t05315\t50.94\t6.96\t4",
  "DE\t50668\tKÃ¶ln\tNorth Rhine-Westphalia\tNW\tCologne\t053\tKöln, Stadt\t05315\t50.95\t6.97\t",
  "zu kurz",
];

describe("plzOrteAusZeilen", () => {
  it("nimmt Orte mit Genauigkeit, sonst nur bekannte Ortsnamen, repariert Umlaute und sortiert", () => {
    expect(plzOrteAusZeilen(zeilen)).toEqual({
      "01945": ["Grünewald", "Guteborn"],
      "14467": ["Potsdam"],
      "14469": ["Potsdam"],
      "15344": ["Rehfelde"],
      "15345": ["Rehfelde"],
      "50667": ["Köln"],
      "50668": ["Köln"],
      "80331": ["München"],
      "93047": ["Regensburg"],
    });
  });

  it("gibt für keine Zeilen ein leeres Objekt", () => {
    expect(plzOrteAusZeilen([])).toEqual({});
  });
});
