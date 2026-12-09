import type { Kontenrahmen } from "@haben/core";
import { splitEntry } from "@haben/import";
import type { Posting } from "./ledger.ts";

/** Warum die Kostenstellen der Buchung nicht in den DATEV-Buchungssatz passen; null = sie passen. */
export function datevKostenstellenProblem(firma: { kontenrahmen: Kontenrahmen }, buchung: Pick<Posting, "date" | "description" | "lines">): string | null {
  if (!buchung.lines.some((zeile) => zeile.kost1 || zeile.kost2)) return null;
  try {
    splitEntry({ ...buchung, voucher: "", locked: false }, firma.kontenrahmen);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Die Aufteilung mit Kostenstellen lässt sich nicht nach DATEV exportieren.";
  }
}
