import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Row } from "./Row.tsx";

/* Beträge stehen in --sans mit gleich breiten Ziffern, --mono bleibt Kennzahlen (DESIGN.md, Schrift und Abstände; #2108) */

const zeile = (props: Parameters<typeof Row>[0]) => renderToStaticMarkup(createElement("table", null, createElement("tbody", null, createElement(Row, props))));

describe("Row", () => {
  it("setzt die Teile eines Betrags als Beträge, nicht in der Schrift der Kennzahlen", () => {
    const html = zeile({ label: "Voraussichtliche Steuer", value: "1.100,00 €", teile: ["ESt 1.000,00 €", "Soli 100,00 €"] });
    expect(html).toContain('<span class="amount">ESt 1.000,00 €</span>');
    expect(html).toContain('<span class="amount">Soli 100,00 €</span>');
    expect(html).not.toContain("mono");
  });

  it("setzt die Kennzahl weiter in --mono", () => {
    expect(zeile({ label: "Steuerfreie Ausfuhrlieferungen", kz: "43", value: "–" })).toContain('<span class="small muted mono"> 43</span>');
  });
});
