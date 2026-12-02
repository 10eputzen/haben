import { direktKategorienFuer } from "@haben/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OwnAccountChoice } from "./EigenesKontoWahl.tsx";
import { KategorieFelder, kategorieAngabe, type KategorieWahl } from "./KategorieFelder.tsx";

/*
 * Eigenes Aufwandskonto im Zuordnungsdialog (#270): Bei einer Ausgabe steht das Feld „Eigenes Konto“ mit den Konten der
 * gewählten Kategorie; die Wahl führt die ID, die Anzeige und die Buchungsvorschau brauchen die aufgelöste Angabe.
 * Alle Daten sind erfunden.
 */

// Der Hinweis unter einer Ausgabe verlinkt die Belege; ohne Router-Kontext rendert der Link nicht
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children?: unknown }) => createElement("a", null, children as never) }));

const KONTEN: OwnAccountChoice[] = [
  { id: "8f14e45f-ea0b-4c1a-9f0d-6c1a2b3d4e5f", account: "4985", name: "Werkstattbedarf", parentCategory: "telefon", archived: false },
  { id: "c9f0f895-fb98-4c4e-8b1d-2e3f4a5b6c7d", account: "4980", name: "Software-Abos", parentCategory: "software", archived: false },
];

const optionen = { kategorien: direktKategorienFuer(), kleinunternehmer: false, ownAccounts: KONTEN };

const render = (value: KategorieWahl) =>
  renderToStaticMarkup(createElement(() => KategorieFelder({ options: optionen, value, amount: -35_70, onChange: () => undefined })));

describe("KategorieFelder mit eigenem Aufwandskonto (#270)", () => {
  it("bietet bei einer Ausgabe die Konten der gewählten Kategorie an, keine fremden", () => {
    const html = render({ kategorie: "telefon", steuersatz: 0 });
    expect(html).toContain("Eigenes Konto");
    expect(html).toContain("4985 Werkstattbedarf");
    expect(html).not.toContain("Software-Abos");
    expect(html).toContain("Konto der Kategorie");
  });

  it("zeigt das gewählte Konto als gewählt und ohne Liste gar kein Feld", () => {
    expect(render({ kategorie: "telefon", steuersatz: 0, ownAccountId: KONTEN[0]!.id })).toContain(`value="${KONTEN[0]!.id}" selected=""`);
    const ohneListe = renderToStaticMarkup(
      createElement(() =>
        KategorieFelder({
          options: { kategorien: direktKategorienFuer(), kleinunternehmer: false },
          value: { kategorie: "telefon", steuersatz: 0 },
          amount: -35_70,
          onChange: () => undefined,
        }),
      ),
    );
    expect(ohneListe).not.toContain("Eigenes Konto");
  });

  it("zeigt bei einer Einnahme kein eigenes Konto", () => {
    expect(render({ kategorie: "erloese", steuersatz: 1900 })).not.toContain("Eigenes Konto");
  });

  it("löst die Wahl zur Angabe auf, mit Nummer, Name und Elternkategorie", () => {
    expect(kategorieAngabe({ kategorie: "telefon", steuersatz: 0, ownAccountId: KONTEN[0]!.id }, KONTEN)).toEqual({
      kategorie: "telefon",
      steuersatz: 0,
      ownAccount: { id: KONTEN[0]!.id, account: "4985", name: "Werkstattbedarf", parentCategory: "telefon" },
    });
    // Ohne Konto bleibt es bei der Angabe ohne eigenes Konto
    expect(kategorieAngabe({ kategorie: "telefon", steuersatz: 0 }, KONTEN)).toEqual({ kategorie: "telefon", steuersatz: 0 });
  });
});
