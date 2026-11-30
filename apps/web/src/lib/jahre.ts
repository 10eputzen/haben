import { currentYear } from "@haben/core";

/** Haben rechnet mit diesen Jahren; Adressen und Server Functions nehmen keine anderen an */
export const ERSTES_JAHR = 2000;
export const LETZTES_JAHR = 2100;

/**
 * Jahre der Auswahl im Seitenkopf, wo die Seite keine Jahre mit Daten kennt: das laufende, die zwei davor und das
 * gezeigte, neuestes zuerst. Weiter zurück oder voraus geht es mit den Pfeilen daneben (DESIGN.md › Seitenkopf)
 */
export function naheJahre(gezeigt: number, heute = currentYear()): number[] {
  return [...new Set([heute, heute - 1, heute - 2, gezeigt])].sort((a, b) => b - a);
}
