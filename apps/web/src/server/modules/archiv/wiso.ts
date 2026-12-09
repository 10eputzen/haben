import { WISO_ORIGINAL_NOTIZ, type WisoPreview, wisoPlugin } from "@haben/import";
import { MAX_ARCHIVE_SIZE } from "./archive.ts";
import { leseUmzugsdatei, UmzugsDateiFehler, uebernimmUmzugsdatei } from "./umzug-plugin.ts";
import { latestImportFor } from "./umzug-lauf.ts";

/*
 * Umzug aus WISO über das Plugin in packages/import/src/umzug/wiso (#2824). Das Plugin wird direkt importiert, nicht über
 * die Liste aus import.meta.glob (umzug-plugins.ts): Diese Datei erreicht auch die Kommandozeile des Belegimports, die
 * Bun ohne Vite ausführt.
 */

/** Name von vor #2824, für Aufrufer und Tests */
export const WisoImportError = UmzugsDateiFehler;

export const MAX_WISO_CSV_SIZE = MAX_ARCHIVE_SIZE;
export const WISO_ORIGINAL_NOTE = WISO_ORIGINAL_NOTIZ;

export async function previewWisoCsv(bytes: Uint8Array): Promise<WisoPreview> {
  return (await leseUmzugsdatei(wisoPlugin, bytes, "")).vorschau;
}

export function wisoSummary(preview: WisoPreview) {
  return {
    years: preview.years,
    dateFrom: preview.dateFrom,
    dateTo: preview.dateTo,
    bookings: preview.bookings,
    rows: preview.rows,
    debitTotal: preview.debitTotal,
    creditTotal: preview.creditTotal,
    warnings: preview.warnings,
  };
}

export const latestWisoImport = () => latestImportFor("wiso");

export async function startWisoImport(actor: string, bytes: Uint8Array, filename: string) {
  const { id, vorschau, imported, skipped } = await uebernimmUmzugsdatei(actor, wisoPlugin, bytes, filename);
  return { id, ...wisoSummary(vorschau), imported, skipped };
}
