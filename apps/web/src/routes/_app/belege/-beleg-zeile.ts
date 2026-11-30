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

/** Sätze einer Betragszeile; bei § 13b und innergemeinschaftlichem Erwerb gibt es keine 0 % */
export function saetze(reverseCharge: boolean): Rate[] {
  return reverseCharge ? [1900, 700] : [1900, 700, 0];
}

/** Satz für eine weitere Betragszeile: der erste ohne Zeile aus `saetze`; `undefined`, wenn jeder Satz eine Zeile hat */
export function freierSatz(rows: { taxRate: Rate }[], reverseCharge: boolean): Rate | undefined {
  const vergeben = new Set(rows.map((r) => r.taxRate));
  return saetze(reverseCharge).find((satz) => !vergeben.has(satz));
}
