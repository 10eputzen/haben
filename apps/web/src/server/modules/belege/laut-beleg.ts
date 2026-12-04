import { inCents, type BasisPoints, type Cents } from "@haben/core";
import { z } from "zod";

/*
 * Was die Auslesung (KI, ZUGFeRD, XRechnung) als Werte „laut Beleg“ gelesen hat (#1975): das Gesamt und die Steuer je Satz,
 * in Belegwährung. Haben hält sie in `documents.extraction` fest, damit das Formular ein Feld markiert, solange darin noch
 * der ausgelesene Wert steht, auch nach dem Speichern. Nur Zahlen, keine Rohdaten; eine neue Auslesung ersetzt sie.
 */

export const LAUT_BELEG = "lautBeleg";

export interface AusgelesenLautBeleg {
  gesamt: Cents | null;
  /** Steuer je Satz in Basispunkten */
  steuer: Record<number, Cents>;
}

/** Für `documents.extraction` aus den ausgelesenen Belegfeldern */
export function lautBelegAus(felder: { amounts: readonly { taxRate: BasisPoints; tax: Cents }[]; statedGross?: Cents | null }): AusgelesenLautBeleg {
  return { gesamt: felder.statedGross ?? null, steuer: Object.fromEntries(felder.amounts.map((a) => [a.taxRate, a.tax])) };
}

/** So steht es in `documents.extraction`; die Sätze als Schlüssel sind Text, Unlesbares je Satz fällt weg */
const betrag = inCents(z.int());
const gespeichert = z.object({ gesamt: betrag.nullable(), steuer: z.record(z.string(), z.unknown()) });

/** Aus `documents.extraction` gelesen; null bei Belegen ohne Auslesung oder aus der Zeit davor */
export function lautBelegGelesen(extraction: Record<string, unknown> | null): AusgelesenLautBeleg | null {
  const gelesen = gespeichert.safeParse(extraction?.[LAUT_BELEG]);
  if (!gelesen.success) return null;
  const steuer = Object.entries(gelesen.data.steuer).flatMap(([satz, tax]) => {
    const wert = betrag.safeParse(tax);
    return /^\d+$/.test(satz) && wert.success ? [[Number(satz), wert.data] as const] : [];
  });
  return { gesamt: gelesen.data.gesamt, steuer: Object.fromEntries(steuer) };
}
