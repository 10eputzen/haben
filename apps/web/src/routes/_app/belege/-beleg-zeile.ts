import { germanDay, isCustomRate, taxRatesOn } from "@haben/core";
import type { Betragszeile, BetragsSatz } from "../../../lib/betragszeile.ts";

// Betragszeile des Belegformulars

export type Rate = BetragsSatz;

export interface AmountState extends Betragszeile {
  vorsteuerAnteil: string;
}

let nextKey = 1;

/** Schlüssel für eine neue Betragszeile */
export function nextRowKey() {
  return nextKey++;
}

/**
 * Vorgaben einer Betragszeile am Tag der Leistung (#696: 16 % und 5 % im 2. Halbjahr 2020, sonst 19 % und 7 %); bei § 13b
 * und innergemeinschaftlichem Erwerb gibt es keine 0 %
 */
export function saetze(reverseCharge: boolean, date = germanDay(new Date())): Rate[] {
  return taxRatesOn(date, reverseCharge).map((entry) => entry.rate);
}

/** Satz, mit dem „+ Steuersatz“ eine Zeile anlegt; `eigener`: Die Zeile ist für einen eigenen Satz da und beginnt beim Regelsatz */
export interface NewRow {
  rate: Rate;
  custom: boolean;
}

/**
 * Satz für eine weitere Betragszeile (#2233, #696): die erste Vorgabe ohne Zeile; hat jede Vorgabe eine, eine Zeile für
 * einen eigenen Satz, solange es noch keinen gibt und einer gehen kann (Euro, kein § 13b). Sie beginnt beim Regelsatz,
 * das Feld bekommt den Fokus für den getippten Satz. `undefined`, wenn keine Zeile mehr dazukommen kann.
 */
export function freierSatz(rows: { taxRate: Rate }[], doc: { reverseCharge: boolean; foreign: boolean; date: string }): NewRow | undefined {
  const vergeben = new Set(rows.map((r) => r.taxRate));
  const presets = saetze(doc.reverseCharge, doc.date);
  const frei = presets.find((satz) => !vergeben.has(satz));
  if (frei !== undefined) return { rate: frei, custom: false };
  if (doc.reverseCharge || doc.foreign || rows.some((r) => isCustomRate(r.taxRate, doc.date))) return undefined;
  return { rate: presets[0]!, custom: true };
}

/**
 * Freier Text für einen eigenen Satz in der Aufteilung (#696): nur in Euro und ohne § 13b, und nur solange die Beträge
 * keinen eigenen Satz haben. Haben sie einen, bietet die Aufteilung ihn in der Liste an (DocumentSplits, `extra`); ein
 * zweiter wäre nach den Beträgen ohne Gegenstück, und erst der Server lehnte ab.
 */
export function splitCustomRateAllowed(rows: { taxRate: Rate }[], doc: { reverseCharge: boolean; foreign: boolean; date: string }): boolean {
  return !doc.reverseCharge && !doc.foreign && !rows.some((r) => isCustomRate(r.taxRate, doc.date));
}
