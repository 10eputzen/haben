import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Beträge stehen in --sans mit gleich breiten Ziffern, auch als Eingabe in einer Kennzahl- oder Tabellenzeile; --mono
 * bleibt Kennungen wie IBAN und der Nummer der Kennzahl (DESIGN.md, Schrift und Abstände; #2108)
 */
const ohneKommentare = (datei: string) => readFileSync(new URL(datei, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = ohneKommentare("../styles.css") + ohneKommentare("../styles/auswertungen.css");

/** Die Deklarationen der Regel mit genau diesem Selektor */
function regel(selektor: string): string {
  const treffer = css.match(new RegExp(`(?:^|\\})\\s*${selektor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
  if (!treffer) throw new Error(`Keine Regel für ${selektor}`);
  return treffer[1]!;
}

describe("Betragseingaben in Zeilen", () => {
  it.each([".kz-row input", ".report-table td.num input"])("%s: --sans mit tabular-nums", (selektor) => {
    const deklarationen = regel(selektor);
    expect(deklarationen).toContain("font-family: var(--sans)");
    expect(deklarationen).toContain("font-variant-numeric: tabular-nums");
  });
});
