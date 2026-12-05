import type { InvoiceFormat } from "../lib/invoice.ts";

// Hülle für den roten Test (#2457): liefert falsche Werte, die Umsetzung folgt im nächsten Commit

export type EditorAbschnitt = "weitere" | "plan" | "anhaenge" | "rabatt";

export interface WeitereWerte {
  language: "de" | "en";
  /** null: Das Angebot hat keine Währung */
  currency: string | null;
  exchangeRate: string;
  /** null: Das Angebot hat kein E-Rechnungsformat */
  format: InvoiceFormat | null;
  buyerOrderReference: string;
  sellerOrderReference: string;
  despatchAdviceReference: string;
  /** Abweichende Lieferanschrift gewählt */
  delivery: boolean;
  serviceFrom: string;
  serviceTo: string;
}

export const weitereAngabenKurz = (_werte: WeitereWerte): string => "";
export const weitereOffen = (_serviceFrom: string, _serviceTo: string, _leistungPflicht: boolean): boolean => false;
export const planKurz = (_zeilen: number): string => "";
export const anhaengeKurz = (_dateien: number): string => "";
export const gesamtrabattKurz = (_text: string): string => "";
export const abschnitteFuerFelder = (_felder: readonly string[]): { abschnitt: Exclude<EditorAbschnitt, "anhaenge">; feld: string }[] => [];
