import { describe, expect, it } from "vitest";
import { LOHNSTEUER_JAHRE } from "../../packages/core/src/lohnsteuer/index.ts";
import { SOZIALVERSICHERUNG_JAHRE } from "../../packages/core/src/sozialversicherung/index.ts";
import { nachgestellt } from "./nachgestellt.ts";
import { pruefeAlles } from "./pruefen.ts";

describe("pruefeAlles", () => {
  it("meldet im Dezember fehlende Werte des nächsten Jahres, auch wenn keine Quelle etwas veröffentlicht hat", async () => {
    // Dezember des letzten Jahres mit Werten in Haben: Das nächste fehlt in beiden Listen, gleich welches Jahr dazukommt
    const jahr = Math.max(...LOHNSTEUER_JAHRE, ...SOZIALVERSICHERUNG_JAHRE);
    const { ergebnis } = await pruefeAlles(new Date(Date.UTC(jahr, 11, 1, 8)), [], nachgestellt({}));
    const schluessel = ergebnis.befunde.map((b) => b.schluessel);
    expect(schluessel).toContain(`pap-${jahr + 1}-fehlt`);
    expect(schluessel).toContain(`sv-${jahr + 1}-fehlt`);
  });
});
