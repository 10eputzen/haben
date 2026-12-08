/**
 * Die Liste PLZ → Ort für Deutschland (#2393) neu erzeugen, mit Netz: `bun scripts/plz-orte/erzeugen.ts`
 *
 * Quelle ist der Postal-Codes-Export von GeoNames (CC BY 4.0, https://download.geonames.org/export/zip/, Datei DE.zip),
 * dieselben Spalten wie in dessen README. Hat eine PLZ Zeilen mit Genauigkeit in Spalte 12, zählen nur sie. Hat sie keine,
 * zählen die übrigen Namen, ohne Firmen und Behörden (ORGANISATION). Dubletten fallen unter den Tisch, Orte je PLZ kommen
 * alphabetisch, die PLZ aufsteigend. Geschrieben wird apps/web/src/lib/plz-orte-de.json im Format von Biome; das Skript
 * formatiert die Datei selbst. Die eingecheckte Datei kommt mit dem Image, im Browser fragt nichts nach außen.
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
 * Namen, die nach Firma oder Behörde klingen. GeoNames führt sie auch ohne Genauigkeit; wo eine PLZ sonst keine Zeile mit
 * Genauigkeit hat, blieben sie sonst als Vorschlag stehen.
 */
const ORGANISATION =
  /\b(GmbH|AG|KG|OHG|GbR|SE|Amt|Finanzamt|Universität|Hochschule|Stadtverwaltung|Landratsamt|Gericht|Amtsgericht|Landgericht|Bank|Sparkasse|Versicherung|Krankenkasse|Krankenhaus|Klinik|Institut|Post|Polizei|Schule|Stiftung|Verwaltung)\b/;

/**
 * Zeilen der DE.txt zu einem Objekt PLZ → Orte. Zeilen mit weniger als zwölf Spalten fallen weg. Hat eine PLZ Zeilen mit
 * Genauigkeit, zählen nur die; sonst die übrigen Namen ohne ORGANISATION.
 */
export function plzOrteAusZeilen(zeilen: readonly string[]): Record<string, string[]> {
  const genau: Record<string, Set<string>> = {};
  const ungenau: Record<string, Set<string>> = {};
  for (const zeile of zeilen) {
    const spalten = zeile.split("\t");
    if (spalten.length < 12) continue;
    const [plz, ort] = [spalten[1]!, spalten[2]!.trim()];
    if (!plz || !ort) continue;
    const je = spalten[11] === "" ? ungenau : genau;
    if (!je[plz]) je[plz] = new Set<string>();
    je[plz]!.add(ort);
  }
  return Object.fromEntries(
    Object.keys({ ...genau, ...ungenau })
      .sort()
      .map((plz) => {
        const mitGenauigkeit = genau[plz];
        const namen = mitGenauigkeit ? [...mitGenauigkeit] : [...(ungenau[plz] ?? [])].filter((ort) => !ORGANISATION.test(ort));
        return [plz, namen.sort((a, b) => a.localeCompare(b, "de"))] as const;
      })
      .filter(([, namen]) => namen.length > 0),
  );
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
