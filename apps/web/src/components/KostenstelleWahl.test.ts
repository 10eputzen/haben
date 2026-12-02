import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KostenstelleWahl, type KostenstellenWahlwert } from "./KostenstelleWahl.tsx";

const kostenstellen: KostenstellenWahlwert[] = [
  { id: "projekt", dimension: "kost1", code: "PROJEKT", name: "Projekt", archivedAt: null },
  { id: "standort", dimension: "kost2", code: "001", name: "Standort", archivedAt: null },
  { id: "alt", dimension: "kost2", code: "002", name: "Alter Standort", archivedAt: "2026-10-10" },
];

function auswahl(dimension?: KostenstellenWahlwert["dimension"], value = "") {
  return renderToStaticMarkup(createElement(KostenstelleWahl, { dimension, kostenstellen, value, onChange: () => {} }));
}

describe("Kostenstellenauswahl je Dimension (#313)", () => {
  it("zeigt in der bestehenden Belegerfassung standardmäßig KOST1", () => {
    expect(auswahl(undefined)).toContain('value="projekt"');
    expect(auswahl(undefined)).not.toContain('value="standort"');
  });

  it("zeigt bei KOST2 nur aktive Wahlwerte und die bisherige archivierte Zuordnung", () => {
    expect(auswahl("kost2")).toContain('value="standort"');
    expect(auswahl("kost2")).not.toContain('value="projekt"');
    expect(auswahl("kost2")).not.toContain('value="alt"');
    expect(auswahl("kost2", "alt")).toMatch(/<option(?=[^>]*value="alt")(?=[^>]*disabled)(?=[^>]*selected)[^>]*>/);
  });
});
