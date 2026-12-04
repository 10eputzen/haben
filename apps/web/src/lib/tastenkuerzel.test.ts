import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kuerzelText } from "./tastatur.ts";
import {
  ALLGEMEINE_KUERZEL,
  BUCHEN_KUERZEL,
  EINKLAPP_KUERZEL,
  FETT_KUERZEL,
  istUebersichtTaste,
  KURSIV_KUERZEL,
  kuerzelFuer,
  PALETTE_ALT_KUERZEL,
  PALETTE_KUERZEL,
  SEITEN_KUERZEL,
  TEXTFELD_KUERZEL,
  UEBERSICHT_KUERZEL,
  UNTERSTRICHEN_KUERZEL,
} from "./tastenkuerzel.ts";

const titel = (pfad: string) => kuerzelFuer(pfad).map((gruppe) => gruppe.titel);
const tasten = (gruppe: { kuerzel: readonly { tasten: readonly (readonly string[])[] }[] }) => gruppe.kuerzel.flatMap((k) => k.tasten);

describe("Tastenkürzel an einer Stelle (#2453)", () => {
  it("zeigt die Kürzel der aktuellen Seite vor den allgemeinen, die der Textfelder zuletzt", () => {
    const danach = ["Allgemein", "In Textfeldern mit F, K, U"];
    expect(titel("/bank")).toEqual(["Bankabgleich", ...danach]);
    expect(titel("/belege/0b9f4a52-6f0e-4c1e-9a43-2d7f5c1e8a10")).toEqual(["Beleg prüfen", ...danach]);
    // Die Liste der Belege und Seiten ohne eigene Kürzel zeigen nur die übrigen
    expect(titel("/belege")).toEqual(danach);
    expect(titel("/rechnungen")).toEqual(danach);
    expect(titel("/")).toEqual(danach);
    // Die Unterseiten der Bank haben die Kürzel des Bankabgleichs nicht (TDD-Review #2495)
    expect(titel("/bank/verbindungen")).toEqual(danach);
    expect(titel("/bank/verbinden/gocardless")).toEqual(danach);
  });

  it("führt Suche, Seitenleiste und die Übersicht selbst unter „Allgemein“", () => {
    expect(tasten(ALLGEMEINE_KUERZEL)).toEqual([PALETTE_KUERZEL, PALETTE_ALT_KUERZEL, EINKLAPP_KUERZEL, UEBERSICHT_KUERZEL]);
    expect(UEBERSICHT_KUERZEL).toEqual(["?"]);
    expect(tasten(SEITEN_KUERZEL.find((g) => g.titel === "Beleg prüfen")!)).toContainEqual(BUCHEN_KUERZEL);
    // Strg+B ist im Textfeld fett, außerhalb die Seitenleiste: zwei Einträge mit denselben Tasten
    expect(tasten(TEXTFELD_KUERZEL)).toEqual([FETT_KUERZEL, KURSIV_KUERZEL, UNTERSTRICHEN_KUERZEL]);
    expect(FETT_KUERZEL).toEqual(EINKLAPP_KUERZEL);
  });

  it("öffnet mit dem Zeichen ? außerhalb von Eingabefeldern, nicht mit Strg, ⌘ oder Alt", () => {
    const taste = (key: string, mehr: Partial<Parameters<typeof istUebersichtTaste>[0]> = {}) =>
      istUebersichtTaste({ key, ctrlKey: false, metaKey: false, altKey: false, target: { tagName: "BODY" } as never, ...mehr });
    // Umschalt+ß auf ISO-DE, Umschalt+/ auf US: Ausgewertet wird das Zeichen
    expect(taste("?")).toBe(true);
    expect(taste("?", { ctrlKey: true })).toBe(false);
    expect(taste("?", { metaKey: true })).toBe(false);
    // AltGr meldet unter Windows Strg und Alt
    expect(taste("?", { altKey: true })).toBe(false);
    expect(taste("ß")).toBe(false);
    expect(taste("/")).toBe(false);
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "BUTTON", getAttribute: (name: string) => (name === "role" ? "combobox" : null) },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(taste("?", { target: target as never }), target.tagName).toBe(false);
    }
  });

  it("stimmt mit den Tabellen in docs/barrierefreiheit.md überein", () => {
    const doku = readFileSync(new URL("../../../../docs/barrierefreiheit.md", import.meta.url), "utf8").split("\n");
    const tabelle = (kopf: string) => {
      const start = doku.indexOf(kopf);
      expect(start, kopf).toBeGreaterThan(-1);
      const ende = doku.findIndex((zeile, i) => i > start && !zeile.startsWith("|"));
      return doku.slice(start + 2, ende);
    };
    const ersteSpalte = (zeile: string) => zeile.split("|")[1]!;
    const steht = (zeilen: readonly string[], variante: readonly string[], wo: string) => {
      const formen = variante.includes("mod") ? [kuerzelText(variante, false), kuerzelText(variante, true)] : [kuerzelText(variante, false)];
      for (const form of formen)
        expect(
          zeilen.some((z) => z.includes(`\`${form}\``)),
          `${wo}: ${form}`,
        ).toBe(true);
    };
    // Allgemeine Kürzel in der Tabelle „Mit der Tastatur bedienen“, je in der ersten Spalte
    const allgemein = tabelle("| Taste | Wirkung |").map(ersteSpalte);
    for (const variante of tasten(ALLGEMEINE_KUERZEL)) steht(allgemein, variante, "Mit der Tastatur bedienen");
    // Kürzel der Seiten und Textfelder: je Gruppe genau eine Zeile, und keine Zeile ohne Gruppe (sie fehlte sonst in der Übersicht)
    const seiten = tabelle("| Seite | Kürzel |");
    const gruppen = [...SEITEN_KUERZEL, TEXTFELD_KUERZEL];
    expect(seiten.map((zeile) => gruppen.filter((g) => ersteSpalte(zeile).includes(g.doku)).length)).toEqual(gruppen.map(() => 1));
    // Beide Richtungen: Jede Taste der Liste steht in der Zeile und jede Taste der Zeile in der Liste (TDD-Review #2495)
    for (const gruppe of gruppen) {
      const zeile = seiten.find((z) => ersteSpalte(z).includes(gruppe.doku))!;
      const inDoku = [...zeile.split("|")[2]!.matchAll(/`([^`]+)`/g)].map((treffer) => treffer[1]);
      const formen = tasten(gruppe).flatMap((v) => (v.includes("mod") ? [kuerzelText(v, false), kuerzelText(v, true)] : [kuerzelText(v, false)]));
      expect(formen.sort(), gruppe.doku).toEqual(inDoku.sort());
    }
  });
});
