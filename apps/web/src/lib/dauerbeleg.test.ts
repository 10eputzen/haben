import { describe, expect, it } from "vitest";
import { betragszeileAusVorlage } from "./betragszeile.ts";
import { vorlagenBetraege } from "./dauerbeleg.ts";

/* Beträge einer Dauerbeleg-Vorlage beim Speichern (#1975): Was das Formular schickt, entscheidet, welche Positionen der
 * nächste Beleg bucht. Telefon 30,00 € + 5,70 € und eine Privatentnahme 10,00 € + 1,90 € je Monat. */

const zeilen = [
  { taxRate: 1900 as const, net: 3_000, tax: 570 },
  { taxRate: 1900 as const, net: 1_000, tax: 190 },
];

describe("Beträge einer Dauerbeleg-Vorlage beim Speichern (#1975)", () => {
  it("beim Anlegen bekommt jede Zeile die gewählte Kategorie", () => {
    const gespeichert = vorlagenBetraege(zeilen, [{}, {}], { gewaehlt: "telefon", geladen: "sonstiges", neu: true });
    expect(gespeichert.map((a) => a.category)).toEqual(["telefon", "telefon"]);
  });

  it("Kategorie gewechselt: Zeilen mit der geladenen Kategorie ziehen mit, die Entnahme bleibt", () => {
    const gespeichert = vorlagenBetraege(
      zeilen,
      [
        { category: "telefon", description: "Telefon betrieblich" },
        { category: "privatentnahme", description: "25 % privat" },
      ],
      { gewaehlt: "internet", geladen: "telefon", neu: false },
    );
    expect(gespeichert.map((a) => a.category)).toEqual(["internet", "privatentnahme"]);
    expect(gespeichert.map((a) => a.description)).toEqual(["Telefon betrieblich", "25 % privat"]);
  });

  it("ohne Wechsel bleibt die Zeilenkategorie, wie sie geladen wurde", () => {
    const gespeichert = vorlagenBetraege(zeilen, [{ category: "telefon" }, { category: "privatentnahme" }], {
      gewaehlt: "telefon",
      geladen: "telefon",
      neu: false,
    });
    expect(gespeichert.map((a) => a.category)).toEqual(["telefon", "privatentnahme"]);
  });

  it("Vorlage aus der Zeit davor bleibt ohne Zeilenkategorie, damit ihr Privatanteil in Prozent gilt", () => {
    const gespeichert = vorlagenBetraege(zeilen, [{}, {}], { gewaehlt: "internet", geladen: "telefon", neu: false });
    expect(gespeichert.map((a) => a.category)).toEqual([undefined, undefined]);
    // Netto, Steuer und Satz gehen unverändert durch
    expect(gespeichert.map((a) => [a.taxRate, a.net, a.tax])).toEqual([
      [1900, 3_000, 570],
      [1900, 1_000, 190],
    ]);
  });
});

describe("Neue Zeile in einer Vorlage mit Positionen (#1975)", () => {
  it("bekommt die Kategorie der Vorlage, statt den Privatanteil still fallen zu lassen", () => {
    // Bestehende Vorlage mit Positionen, im Formular kommt eine Satzzeile dazu („+ Steuersatz“): Sie hat noch keine
    // eigene Kategorie. Ohne diesen Fall entstünde ein Mischzustand, und der Prozentwert der Vorlage fiele weg.
    const betraege = [
      { taxRate: 1900 as const, net: 1_000, tax: 190 },
      { taxRate: 700 as const, net: 500, tax: 35 },
    ];
    const zeilenEingabe = [{ category: "telefon" as const, description: "" }, { description: "" }];
    const gespeichert = vorlagenBetraege(betraege, zeilenEingabe, { gewaehlt: "telefon", geladen: "telefon", neu: false });
    expect(gespeichert.map((z) => z.category)).toEqual(["telefon", "telefon"]);
  });

  it("lässt den Altbestand ohne jede Zeilenkategorie in Ruhe", () => {
    // Vorlage aus der Zeit davor: keine Zeile trägt eine Kategorie, der Prozentwert bleibt gültig
    const betraege = [
      { taxRate: 1900 as const, net: 1_000, tax: 190 },
      { taxRate: 700 as const, net: 500, tax: 35 },
    ];
    const gespeichert = vorlagenBetraege(betraege, [{}, {}], { gewaehlt: "telefon", geladen: "telefon", neu: false });
    expect(gespeichert.map((z) => z.category)).toEqual([undefined, undefined]);
  });
});

describe("Vorlage mit Positionen laden und unverändert speichern (#1975)", () => {
  it("behält Kategorie und Beschreibung jeder Zeile, auch die der Entnahme", () => {
    // So lädt das Formular eine gespeicherte Vorlage (betragszeileAusVorlage) und schickt sie ohne Änderung zurück.
    // Fiele die Kategorie beim Laden weg, gälte die Vorlage als Altbestand: Die Entnahme würde betrieblich gebucht.
    const gespeichert = [
      { taxRate: 1900 as const, net: 3_000, tax: 570, category: "telefon", description: "Telefon betrieblich" },
      { taxRate: 1900 as const, net: 1_000, tax: 190, category: "privatentnahme", description: "25 % privat" },
    ];
    const formular = gespeichert.map((a, i) => betragszeileAusVorlage(i, a, true));
    const wieder = vorlagenBetraege(gespeichert, formular, { gewaehlt: "telefon", geladen: "telefon", neu: false });
    expect(wieder.map((a) => [a.category, a.description])).toEqual([
      ["telefon", "Telefon betrieblich"],
      ["privatentnahme", "25 % privat"],
    ]);
  });
});
