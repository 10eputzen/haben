import { describe, expect, it } from "vitest";
import { euerAusZeilen, kontenAnteilig, leereEuerAusJournal, type EuerJournalZeile } from "./journal-euer.ts";

describe("Kostenstellen in der bestehenden EÜR-Wirkung (#2521)", () => {
  const a = { kost1: "A", kost2: null, betrag: 60 };
  const b = { kost1: "B", kost2: "NORD", betrag: 40 };
  const zeile = { account: "4530", debit: 100, credit: 0, taxCode: null, kostenanteile: [a, b] };

  it("zerlegt die ermittelte Kontowirkung, ohne die amtliche EÜR-Zeile zu verändern", () => {
    const mit = euerAusZeilen("SKR03", [zeile], "sonst", leereEuerAusJournal(true));
    const ohne = euerAusZeilen("SKR03", [zeile], "sonst");
    expect(mit.zeilen).toEqual(ohne.zeilen);
    expect(mit.konten).toMatchObject([{ betrag: 100, kostenanteile: [a, b] }]);
  });

  it("verteilt die bereits gerundete Belegteilzahlung centgenau", () => {
    const zeilen: EuerJournalZeile[] = [zeile];
    expect(kontenAnteilig("SKR03", zeilen, "sonst", { "ausgabe:kfzBetrieb": 51 })).toMatchObject([
      {
        betrag: 51,
        kostenanteile: [
          { ...a, betrag: 31 },
          { ...b, betrag: 20 },
        ],
      },
    ]);
  });

  it("behält gegenläufige Kostenstellen bei einem wirksamen saldierten Journalposten", () => {
    const ausgleich = { ...zeile, debit: 60, credit: 60, kostenanteile: [a, { ...b, betrag: -60 }] };
    const mit = euerAusZeilen("SKR03", [ausgleich], "sonst", leereEuerAusJournal(true), false, true);
    const ohne = euerAusZeilen("SKR03", [ausgleich], "sonst", leereEuerAusJournal(true));
    expect(mit.zeilen).toEqual(ohne.zeilen);
    expect(ohne.konten).toEqual([]);
    expect(mit.konten).toMatchObject([{ betrag: 0, kostenanteile: [a, { ...b, betrag: -60 }] }]);
  });
});
