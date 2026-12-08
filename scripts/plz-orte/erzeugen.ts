/**
 * Die Liste PLZ → Ort für Deutschland (#2393) neu erzeugen, mit Netz: `bun scripts/plz-orte/erzeugen.ts`
 *
 * Quelle ist der Postal-Codes-Export von GeoNames (CC BY 4.0, https://download.geonames.org/export/zip/, Datei DE.zip),
 * dieselben Spalten wie in dessen README. Hat eine PLZ Zeilen mit Genauigkeit in Spalte 12, zählen nur sie. Sonst zählen
 * ihre Namen, die auch anderswo als Ort mit Genauigkeit vorkommen: „Potsdam“ ja, eine Firma oder Behörde wie „BMW“ nicht.
 * Doppelte Namen fallen unter den Tisch, „Rehfelde Rehfelde“ wird zu „Rehfelde“, Orte je PLZ stehen alphabetisch.
 * Geschrieben wird apps/web/src/lib/plz-orte-de.json im Format von Biome; das Skript formatiert die Datei selbst. Die
 * eingecheckte Datei kommt mit dem Image, im Browser fragt nichts nach außen.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const QUELLE = "https://download.geonames.org/export/zip/DE.zip";

/** Der Zielort der Liste */
export const zielDatei = fileURLToPath(new URL("../../apps/web/src/lib/plz-orte-de.json", import.meta.url));

/**
 * Zeilen der DE.txt zu einem Objekt PLZ → Orte. Zeilen mit weniger als zwölf Spalten fallen weg. Hat eine PLZ Zeilen mit
 * Genauigkeit, zählen nur die; sonst die Namen, die anderswo mit Genauigkeit stehen.
 */
export function plzOrteAusZeilen(zeilen: readonly string[]): Record<string, string[]> {
  const jePlz: Record<string, { genau: Set<string>; ungenau: Set<string> }> = {};
  for (const zeile of zeilen) {
    const spalten = zeile.split("\t");
    if (spalten.length < 12) continue;
    const [plz, ort] = [spalten[1]!, umlaute(spalten[2]!.trim())];
    if (!plz || !ort) continue;
    if (!jePlz[plz]) jePlz[plz] = { genau: new Set(), ungenau: new Set() };
    (spalten[11] === "" ? jePlz[plz]!.ungenau : jePlz[plz]!.genau).add(ort);
  }
  const bekannt = new Set(Object.values(jePlz).flatMap((eintrag) => [...eintrag.genau]));
  return Object.fromEntries(
    Object.keys(jePlz)
      .sort()
      .map((plz) => {
        const { genau, ungenau } = jePlz[plz]!;
        const namen = genau.size > 0 ? [...genau] : [...ungenau].map(ohneDoppelung).filter((ort) => bekannt.has(ort));
        const eindeutig = new Set(namen.map(ohneDoppelung));
        return [plz, [...eindeutig].sort((a, b) => a.localeCompare(b, "de"))] as const;
      })
      .filter(([, namen]) => namen.length > 0),
  );
}

/** GeoNames führt einzelne Namen als UTF-8-Bytes in Latin-1 gelesen („KÃ¶ln“); zurück zur richtigen Schreibweise */
function umlaute(ort: string): string {
  if (!/[ÃÂ]/.test(ort)) return ort;
  const repariert = Buffer.from(ort, "latin1").toString("utf8");
  return repariert.includes("\uFFFD") ? ort : repariert;
}

/** „Rehfelde Rehfelde“ ist GeoNames-Schreibweise für den Ortsteil im gleichnamigen Ort; doppelt sagt nichts */
function ohneDoppelung(ort: string): string {
  const [erstes, zweites] = ort.split(" ");
  return erstes && erstes === zweites ? erstes : ort;
}

async function main() {
  const arbeitsbereich = mkdtempSync(join(tmpdir(), "plz-orte-"));
  try {
    const zip = join(arbeitsbereich, "DE.zip");
    const antwort = await fetch(QUELLE);
    if (!antwort.ok) throw new Error(`GeoNames antwortet mit ${antwort.status}: ${QUELLE}`);
    writeFileSync(zip, Buffer.from(await antwort.arrayBuffer()));
    const entpacken = spawnSync("unzip", ["-o", "-q", zip, "DE.txt", "-d", arbeitsbereich], { encoding: "utf8" });
    if (entpacken.status !== 0) throw new Error(`unzip fehlt oder schlägt fehl: ${entpacken.stderr}`);
    const zeilen = readFileSync(join(arbeitsbereich, "DE.txt"), "utf8").split("\n").filter(Boolean);
    const orte = plzOrteAusZeilen(zeilen);
    mkdirSync(join(zielDatei, ".."), { recursive: true });
    writeFileSync(zielDatei, `${JSON.stringify(orte, null, 2)}\n`);
    const format = spawnSync("bunx", ["biome", "format", "--write", zielDatei], { encoding: "utf8" });
    if (format.status !== 0) throw new Error(`Biome formatiert die Datei nicht: ${format.stderr}`);
    const plzZahl = Object.keys(orte).length;
    console.log(`plz-orte-de.json geschrieben: ${plzZahl} PLZ, ${Object.values(orte).flat().length} Orte.`);
  } finally {
    rmSync(arbeitsbereich, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
