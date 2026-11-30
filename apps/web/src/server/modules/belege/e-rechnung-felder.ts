import type { IncomingInvoice } from "@haben/dokumente";
import { positionenAusRechnungszeilen } from "./e-rechnung-zeilen.ts";
import type { ExtractedFields } from "./extraction.ts";

/*
 * Die Felder einer E-Rechnung (ZUGFeRD/XRechnung) als ExtractedFields, aus documents.ts hierher gezogen: derselbe Weg
 * wie bei der KI-Auslesung. Die Rechnungszeilen (BG-25) werden dabei zu Positionen, wenn sie zu den Beträgen je Satz
 * passen (#1975).
 */

/** Felder aus einer E-Rechnung; ein Steuersatz außer 19, 7 und 0 % wird zum Hinweis statt zu einem Betrag */
export function fieldsFromEInvoice(invoice: IncomingInvoice): ExtractedFields {
  const warnings: string[] = [];
  const amounts = invoice.taxes.flatMap((t) => {
    if (t.rate !== 1900 && t.rate !== 700 && t.rate !== 0) {
      warnings.push(`Steuersatz ${t.rate / 100} % wird nicht unterstützt`);
      return [];
    }
    return [{ taxRate: t.rate as 1900 | 700 | 0, net: t.base, tax: t.tax }];
  });
  if (invoice.currency !== "EUR") warnings.push(`Währung ${invoice.currency}: bitte den Umrechnungskurs eintragen`);
  // Rechnungszeilen (BG-25) als Positionen (#1975), wenn sie zu den Beträgen je Satz passen; sonst eine je Steuersatz
  const positionen = positionenAusRechnungszeilen(invoice.lines, amounts, warnings);
  return {
    supplierName: invoice.seller.name,
    supplierUstId: invoice.seller.ustId ?? "",
    invoiceNumber: invoice.number,
    documentDate: invoice.issueDate,
    dueDate: invoice.dueDate ?? null,
    // BT-73/BT-74 der E-Rechnung: der Leistungszeitraum ist die beste Vorbelegung, die ein Beleg mitbringt (#693)
    serviceFrom: invoice.serviceFrom ?? null,
    serviceTo: invoice.serviceTo ?? null,
    currency: invoice.currency,
    category: "sonstiges",
    amounts,
    ...(positionen ? { positionen } : {}),
    // BT-112, Gesamtbetrag mit Umsatzsteuer, in der Währung der Rechnung (#1975)
    statedGross: invoice.gross,
    warnings,
  };
}

/** Ein Betrag je Steuersatz (eindeutiger Index): z. B. 0 % „Z“ und „E“ einer E-Rechnung zusammen */
export function amountsByRate(amounts: ExtractedFields["amounts"]): ExtractedFields["amounts"] {
  const byRate = new Map<number, ExtractedFields["amounts"][number]>();
  for (const a of amounts) {
    const seen = byRate.get(a.taxRate);
    byRate.set(a.taxRate, seen ? { ...seen, net: seen.net + a.net, tax: seen.tax + a.tax } : { ...a });
  }
  return [...byRate.values()];
}
