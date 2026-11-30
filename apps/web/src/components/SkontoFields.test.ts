import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseSkontoRows, SkontoFields, toSkontoRows } from "./SkontoFields.tsx";

describe("Skontostufen im Formular", () => {
  it("zeigt Sätze mit Komma und lässt nur ,00 weg", () => {
    const rows = toSkontoRows([
      { days: 10, percent: 200 },
      { days: 14, percent: 250 },
    ]);
    expect(rows.map((r) => [r.percent, r.days])).toEqual([
      ["2", "10"],
      ["2,50", "14"],
    ]);
  });

  it("liest die Zeilen wieder als Basispunkte", () => {
    expect(parseSkontoRows(toSkontoRows([{ days: 14, percent: 250 }]))).toEqual({ stufen: [{ days: 14, percent: 250 }], valid: true });
  });
});

describe("Skontostufe hinzufügen bei der Höchstzahl (#2233)", () => {
  const html = (stufen: number) =>
    renderToStaticMarkup(
      createElement(SkontoFields, {
        id: "skonto",
        rows: toSkontoRows(Array.from({ length: stufen }, (_, i) => ({ days: 7 + i, percent: 200 }))),
        onChange: () => undefined,
      }),
    );

  it("bei 3 Stufen fehlt der Knopf, an seiner Stelle steht die Grenze", () => {
    expect(html(3)).not.toContain("Skontostufe hinzufügen");
    expect(html(3)).toContain(">Höchstens 3 Skontostufen.</p>");
  });

  it("darunter steht der Knopf, ohne den Satz", () => {
    expect(html(2)).toContain("Skontostufe hinzufügen</button>");
    expect(html(2)).not.toContain("Höchstens 3 Skontostufen.");
  });
});
