import { describe, expect, it } from "vitest";
import { kontenrahmenDerZeilen, postenKacheln } from "./konten-kacheln.ts";

const saldo = { forderungen: 595_00, verbindlichkeiten: 238_00 };

describe("postenKacheln", () => {
  it.each([
    ["SKR03", "Forderungen (1400)", "Verbindlichkeiten (1600)"],
    ["SKR04", "Forderungen (1200)", "Verbindlichkeiten (3300)"],
  ] as const)("ohne Vortrag (%s): nach dem Konto benannt, mit den offenen Posten, wo sie abweichen", (kontenrahmen, forderungen, verbindlichkeiten) => {
    // Rechnung 1.190,00 € und Beleg 130,90 € aus dem Vorjahr sind noch offen, stehen aber nicht auf den Konten
    const kacheln = postenKacheln({ kontenrahmen, vortrag: false, laufendesJahr: true, saldo, offen: { forderungen: 1_785_00, verbindlichkeiten: 368_90 } });
    expect(kacheln).toEqual([
      {
        label: forderungen,
        wert: 595_00,
        hinweis: "Saldo ohne Vortrag aus dem Vorjahr",
        offen: { betrag: 1_785_00, anker: "receivables" },
      },
      {
        label: verbindlichkeiten,
        wert: 238_00,
        hinweis: "Saldo ohne Vortrag aus dem Vorjahr",
        offen: { betrag: 368_90, anker: "payables" },
      },
    ]);
    expect(kacheln.map((k) => k.label).join()).not.toMatch(/Offene/);
  });

  it("ohne Vortrag: kein Verweis, wo Saldo und offene Posten gleich sind; auch 0,00 € offen ist eine Abweichung", () => {
    const kacheln = postenKacheln({ kontenrahmen: "SKR03", vortrag: false, laufendesJahr: true, saldo, offen: { forderungen: 595_00, verbindlichkeiten: 0 } });
    expect(kacheln.map((k) => k.offen)).toEqual([null, { betrag: 0, anker: "payables" }]);
  });

  it("ohne Vortrag in einem vergangenen Jahr: nur die Zeile, kein Verweis auf die offenen Posten von heute", () => {
    const kacheln = postenKacheln({
      kontenrahmen: "SKR03",
      vortrag: false,
      laufendesJahr: false,
      saldo,
      offen: { forderungen: 1_785_00, verbindlichkeiten: 368_90 },
    });
    expect(kacheln.map((k) => [k.label, k.hinweis, k.offen])).toEqual([
      ["Forderungen (1400)", "Saldo ohne Vortrag aus dem Vorjahr", null],
      ["Verbindlichkeiten (1600)", "Saldo ohne Vortrag aus dem Vorjahr", null],
    ]);
  });

  it.each(["SKR03", "SKR04"] as const)("mit Vortrag (GmbH, UG, %s): Namen und Zahlen wie bisher", (kontenrahmen) => {
    expect(postenKacheln({ kontenrahmen, vortrag: true, laufendesJahr: true, saldo, offen: null })).toEqual([
      { label: "Offene Forderungen", wert: 595_00, hinweis: "Rechnungen noch nicht bezahlt", offen: null },
      { label: "Offene Verbindlichkeiten", wert: 238_00, hinweis: "Belege noch nicht bezahlt", offen: null },
    ]);
  });
});

describe("kontenrahmenDerZeilen", () => {
  it("nimmt den Kontenrahmen, in dem das Jahr gebucht ist, nicht den eingestellten", () => {
    // Zum Jahreswechsel von SKR03 auf SKR04 gewechselt: Das Vorjahr steht weiter in SKR03, die Kachel heißt „Forderungen (1400)“
    const zeilen = [{ kontenrahmen: "SKR03" as const }, { kontenrahmen: "SKR03" as const }];
    expect(kontenrahmenDerZeilen(zeilen, "SKR04")).toBe("SKR03");
    expect(postenKacheln({ kontenrahmen: kontenrahmenDerZeilen(zeilen, "SKR04"), vortrag: false, laufendesJahr: true, saldo, offen: null })[0]?.label).toBe(
      "Forderungen (1400)",
    );
  });

  it("ohne Buchungen der eingestellte", () => {
    expect(kontenrahmenDerZeilen([], "SKR04")).toBe("SKR04");
  });
});
