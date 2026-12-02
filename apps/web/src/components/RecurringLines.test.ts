import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { positionsFehler } from "../lib/editor-lines.ts";
import type { KostenstellenWahlwert } from "./KostenstelleWahl.tsx";
import { lineState, parseLine, RecurringLineRow } from "./RecurringLines.tsx";

/*
 * Zeile einer Vorlage (#1277): Die Zellen stehen ohne `Field`; jede trägt bei ihrem Fehler selbst `aria-invalid` und zeigt per
 * `aria-describedby` auf ihre eigene Meldung unter der Zeile. Vor dem ersten Speichern ist nichts markiert.
 */

const position = { description: "", detail: "", quantity: 0, unit: "Psch.", unitPrice: 9500, taxRate: 1900 as const };
const line = lineState(position);

function render(nachDemSpeichern: boolean, removable = false, zeile = line, kostenstellen: KostenstellenWahlwert[] = []) {
  const fehler = positionsFehler(zeile);
  return renderToStaticMarkup(
    createElement(() =>
      RecurringLineRow({
        line: zeile,
        parsed: parseLine(zeile, false),
        index: 0,
        special: false,
        amountLabel: "Netto",
        units: [],
        kostenstellen,
        meldung: (feld) => (nachDemSpeichern ? (fehler[feld] ?? undefined) : undefined),
        removable,
        griff: null,
        nummer: "1",
        arbeitskosten: false,
        update: () => undefined,
        remove: () => undefined,
      }),
    ),
  );
}

/** Das Eingabefeld mit diesem aria-label */
const eingabe = (html: string, label: string) => html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";

describe("RecurringLineRow", () => {
  it("markiert vor dem ersten Speichern nichts", () => {
    const html = render(false);
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("field-error");
  });

  it("markiert nach dem Speichern genau die Felder mit Fehler, jedes mit seiner Meldung", () => {
    const html = render(true);
    const id = (feld: string) => `pos-fehler-${line.key}-${feld}`;
    expect(eingabe(html, "Beschreibung Position 1")).toContain(`aria-invalid="true"`);
    expect(eingabe(html, "Beschreibung Position 1")).toContain(`aria-describedby="${id("beschreibung")}"`);
    expect(eingabe(html, "Menge Position 1")).toContain(`aria-invalid="true"`);
    expect(eingabe(html, "Menge Position 1")).toContain(`aria-describedby="${id("menge")}"`);
    expect(eingabe(html, "Einzelpreis Position 1 in Euro")).not.toContain("aria-invalid");
    expect(eingabe(html, "Einzelpreis Position 1 in Euro")).not.toContain("aria-describedby");
    expect(html).toContain(`<span id="${id("beschreibung")}" class="field-error">Trag die Beschreibung ein.</span>`);
    expect(html).toContain(`<span id="${id("menge")}" class="field-error">Trag eine Menge über 0 ein, etwa 2 oder 1,5.</span>`);
    expect(html.indexOf(`<span id="${id("beschreibung")}"`)).toBeLessThan(html.indexOf(`<span id="${id("menge")}"`));
  });

  it("zeigt „Entfernen“ nur, wenn die Position nicht die einzige ist (#2199)", () => {
    expect(render(false)).not.toContain("Position 1 entfernen");
    expect(render(false, true)).toContain(`aria-label="Position 1 entfernen"`);
  });

  it("behält beide Kostenstellen beim Bearbeiten und zeigt die archivierte Auswahl nur an dieser Position", () => {
    const zeile = lineState({ ...position, kost1Id: "projekt", kost2Id: "standort" });
    const kostenstellen: KostenstellenWahlwert[] = [
      { id: "projekt", dimension: "kost1", code: "PROJEKT", name: "Projekt", archivedAt: "2026-07-01" },
      { id: "standort", dimension: "kost2", code: "001", name: "Standort", archivedAt: null },
    ];
    const html = render(false, false, zeile, kostenstellen);
    expect(html).toContain("KOST1 · Position 1");
    expect(html).toContain("KOST2 · Position 1");
    expect(html).toContain('<option value="projekt" disabled="" selected="">PROJEKT · Projekt (archiviert)</option>');
    expect(html).toContain('<option value="standort" selected="">001 · Standort</option>');
    expect(render(false, false, line, kostenstellen)).not.toContain("Projekt (archiviert)");
    expect(parseLine({ ...zeile, description: "Wartung" }, false)).toMatchObject({ description: "Wartung", kost1Id: "projekt", kost2Id: "standort" });
  });
});
