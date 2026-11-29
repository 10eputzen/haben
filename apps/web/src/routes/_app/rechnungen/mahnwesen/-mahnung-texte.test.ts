import { describe, expect, it } from "vitest";
import { fremdeStufe, fristText, tageText } from "./-mahnung-texte.ts";

describe("Texte der Mahnliste", () => {
  it("sagt, dass die Frist der letzten Mahnung noch läuft, statt es nur mit der Farbe des Knopfs zu zeigen (#2108)", () => {
    expect(fristText(true, "2026-12-10")).toBe("Frist läuft bis 10.12.2026");
    expect(fristText(false, "2026-11-10")).toBe("Frist bis 10.11.2026");
  });

  it("schreibt sevDesk wie der Anbieter, andere Quellen unverändert", () => {
    expect(fremdeStufe("sevdesk", 2)).toBe("Stufe 2 in sevDesk");
    expect(fremdeStufe("lexoffice", 1)).toBe("Stufe 1 in lexoffice");
  });

  it("zählt die Tage überfällig mit „1 Tag“ in der Einzahl (#2185)", () => {
    expect(tageText(1)).toBe("1 Tag");
    expect(tageText(2)).toBe("2 Tage");
    expect(tageText(34)).toBe("34 Tage");
  });
});
