import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Felder für IBAN, BIC, Steuernummer, USt-IdNr., Gläubiger-ID, Leitweg-ID und Versicherungsnummer ohne
 * Rechtschreibprüfung und ohne automatische Großschreibung: Am Handy „korrigiert“ die Tastatur sonst Ziffern- und
 * Buchstabenfolgen (#2108, DESIGN.md, Felder). Geprüft wird jedes `Field`, dessen Feldname eine dieser Kennungen nennt,
 * als Text oder als `<Label text="…">` (Anteilseigner), damit ein neues Feld es nicht vergisst.
 */

const src = fileURLToPath(new URL("..", import.meta.url));
const FELDNAME = /<Field\s+label=(?:"([^"]*)"|\{<Label text="([^"]*)")/g;
const KENNUNG = /IBAN|BIC|Steuernummer|USt-IdNr\.|Gläubiger-ID|Leitweg-ID|Versicherungsnummer/;

function tsxDateien(ordner: string): string[] {
  return readdirSync(ordner, { withFileTypes: true }).flatMap((eintrag) => {
    const pfad = join(ordner, eintrag.name);
    if (eintrag.isDirectory()) return tsxDateien(pfad);
    return eintrag.name.endsWith(".tsx") ? [pfad] : [];
  });
}

/** Je Feld mit Kennung: Datei, Feldname und der Text bis zum Ende des Felds */
function kennungsfelder(): { datei: string; name: string; inhalt: string }[] {
  return tsxDateien(src).flatMap((datei) => {
    const text = readFileSync(datei, "utf8");
    return [...text.matchAll(FELDNAME)]
      .map((treffer) => ({
        datei: datei.slice(src.length),
        name: (treffer[1] ?? treffer[2])!,
        inhalt: text.slice(treffer.index, text.indexOf("</Field>", treffer.index)),
      }))
      .filter(({ name }) => KENNUNG.test(name));
  });
}

describe("Felder für Kennungen", () => {
  it("findet die Felder (sonst prüft der Test nichts)", () => {
    expect(kennungsfelder().length).toBeGreaterThan(10);
  });

  it("schalten Rechtschreibprüfung und automatische Großschreibung aus", () => {
    const ohne = kennungsfelder()
      .filter(({ inhalt }) => !inhalt.includes("spellCheck={false}") || !inhalt.includes('autoCapitalize="off"'))
      .map(({ datei, name }) => `${datei}: ${name}`);
    expect(ohne).toEqual([]);
  });
});
