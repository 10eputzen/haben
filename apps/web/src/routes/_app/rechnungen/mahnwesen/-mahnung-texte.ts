import { formatDate } from "../../../../lib/format.ts";

/**
 * Frist der letzten Mahnung. Dass sie noch läuft, steht im Text statt in der Farbe des Knopfs: Knöpfe einer Zeile sind
 * `btn btn-sm`, `btn-primary` bleibt der einen Hauptaktion (DESIGN.md, Reihenfolge der Knöpfe; #2108)
 */
export function fristText(waiting: boolean, dueDate: string): string {
  return `Frist ${waiting ? "läuft bis" : "bis"} ${formatDate(dueDate)}`;
}

/** Mahnstufe aus einem anderen Programm, etwa „Stufe 2 in sevDesk“ */
export function fremdeStufe(source: string, level: number | string): string {
  return `Stufe ${level} in ${source === "sevdesk" ? "sevDesk" : source}`;
}

/** Tage überfällig, „1 Tag“ in der Einzahl (#2185) */
export function tageText(days: number): string {
  return `${days} ${days === 1 ? "Tag" : "Tage"}`;
}
