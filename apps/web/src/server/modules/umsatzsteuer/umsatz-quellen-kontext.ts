import type { TaxTreatment } from "@haben/core";
import type { vatFiguresContext } from "./vat-figures.ts";

/**
 * Steuerfälle der Ausgangsrechnung, die auch bei Ist-Versteuerung nach Rechnungsdatum gemeldet werden: Reverse Charge
 * (Kz 21) und innergemeinschaftliche Lieferungen (Kz 41) im Voranmeldungszeitraum, in dem die Rechnung ausgestellt ist,
 * spätestens im Folgemonat der Leistung (§ 18b Satz 1 und 2 UStG); Haben nimmt das Rechnungsdatum. Ebenso nicht steuerbare
 * Leistungen ins Drittland (Kz 45): DATEV weist bei Ist-Versteuerung nur steuerpflichtige und steuerfreie inländische
 * Umsätze mit der Zahlung aus, nicht steuerbare Umsätze im Drittland schon mit der Rechnung (DATEV-Dok. 1080673).
 * Bauleistungen nach § 13b Abs. 5 UStG (Kz 60): Beim Kunden entsteht die Steuer mit der Rechnung, spätestens mit Ablauf
 * des Monats nach der Leistung (§ 13b Abs. 2 UStG); den Tag setzt invoiceTaxReader().date. Auch bei Ist-Versteuerung
 * erfolgt der Ausweis in Kz 60 bereits mit der Rechnung, nicht erst bei Zahlung (DATEV-Dok. 1007335, Abschn. 3.1 zu
 * SKR03 8337 / SKR04 4337; #1934).
 */
export const NACH_RECHNUNGSDATUM = ["reverse_charge", "bauleistung_13b", "ig_lieferung", "drittland", "eu_sonstige"] as const satisfies readonly TaxTreatment[];

/** Cache und Leser der Steuerdaten für einen Leseaufruf (`vatFiguresContext`) */
export type VatFiguresContext = ReturnType<typeof vatFiguresContext>;

/** Versteuerungsart, die für diese Rechnung gilt; Zahlungen tragen die Rechnung als `invoiceId` statt `id` */
export function rechnungsModus(context: VatFiguresContext, invoice: Parameters<VatFiguresContext["taxes"]["companyMode"]>[0] & { invoiceId?: string }) {
  return context.taxes.companyMode({ ...invoice, id: invoice.id ?? invoice.invoiceId });
}
