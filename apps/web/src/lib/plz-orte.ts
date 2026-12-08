import { plzProblem } from "@haben/core";
import plzOrteDe from "./plz-orte-de.json" with { type: "json" };

/**
 * Orte zur deutschen PLZ (#2393): Die Liste aus GeoNames (CC BY 4.0, https://download.geonames.org/export/zip/) kommt mit
 * dem Image, `scripts/plz-orte/erzeugen.ts` erzeugt sie neu. Ohne Netz: Der Vorschlag liest nur diese Liste, der Browser
 * ruft nichts nach außen auf. Sie ist ein Vorschlag, nichts weiter: Ein getippter Ort bleibt stehen, keiner wird
 * abgelehnt oder ersetzt.
 */
const ORTE_ZU_PLZ: ReadonlyMap<string, readonly string[]> = new Map(Object.entries(plzOrteDe));

/** Die Orte zu einer deutschen PLZ; leer, wenn die PLZ keine fünf Ziffern hat oder die Liste sie nicht kennt */
export function orteZuPlz(plz: string): readonly string[] {
  const wert = plz.trim();
  // Dieselbe Prüfung wie am Feld (plzProblem): erst eine vollständige deutsche PLZ schlägt vor
  return wert !== "" && plzProblem("DE", wert) === null ? (ORTE_ZU_PLZ.get(wert) ?? []) : [];
}
