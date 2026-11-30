import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocumentSplits, parseSplitRows, splitRow } from "./DocumentSplits.tsx";

describe("Aufteilung im Belegformular (#1975)", () => {
  it("eine Zeile aus Auslesung oder E-Rechnung behält beim Speichern ihre Beschreibung", () => {
    // Die Beschreibung steht nicht im Formular; ohne sie zu tragen, löschte das erste Speichern sie an jeder Position
    const zeilen = [splitRow("telefon", 1900, "33,60", "", "Internet"), splitRow("telefon", 1900, "8,53", "", "Telefon")];
    expect(parseSplitRows(zeilen)?.map((z) => z.description)).toEqual(["Internet", "Telefon"]);
  });

  it("eine neue Zeile hat keine Beschreibung", () => {
    expect(parseSplitRows([splitRow("buero", 700, "10,00")])?.map((z) => z.description)).toEqual([""]);
  });
});

describe("Entfernen in der Aufteilung (#2199)", () => {
  const html = (zeilen: number) =>
    renderToStaticMarkup(
      createElement(DocumentSplits, {
        rows: Array.from({ length: zeilen }, () => splitRow("buero", 1900, "10,00")),
        amounts: [{ taxRate: 1900, net: 1000 * zeilen, tax: 190 * zeilen }],
        categories: [{ value: "buero", label: "Bürobedarf" }],
        disabled: false,
        onChange: () => undefined,
        onDissolve: () => undefined,
      }),
    );
  const knoepfe = (markup: string) => markup.match(/aria-label="Zeile \d+ der Aufteilung entfernen"/g) ?? [];

  it("fehlt an den zwei Zeilen, die eine Aufteilung braucht, statt gesperrt dazustehen", () => {
    expect(knoepfe(html(2))).toEqual([]);
  });

  it("steht ab der dritten Zeile an jeder Zeile", () => {
    expect(knoepfe(html(3))).toHaveLength(3);
    expect(html(3)).not.toMatch(/<button[^>]*disabled[^>]*Aufteilung entfernen/);
  });
});

describe("+ Zeile bei der Höchstzahl (#2233)", () => {
  const html = (zeilen: number) =>
    renderToStaticMarkup(
      createElement(DocumentSplits, {
        rows: Array.from({ length: zeilen }, () => splitRow("buero", 1900, "1,00")),
        amounts: [{ taxRate: 1900, net: 100 * zeilen, tax: 19 * zeilen }],
        categories: [{ value: "buero", label: "Bürobedarf" }],
        disabled: false,
        onChange: () => undefined,
        onDissolve: () => undefined,
      }),
    );

  it("bei 50 Zeilen fehlt der Knopf, an seiner Stelle steht die Grenze", () => {
    expect(html(50)).not.toContain(">+ Zeile</button>");
    expect(html(50)).toContain(">Höchstens 50 Zeilen.</p>");
  });

  it("darunter steht der Knopf, ohne den Satz", () => {
    expect(html(49)).toContain(">+ Zeile</button>");
    expect(html(49)).not.toContain("Höchstens 50 Zeilen.");
  });
});
