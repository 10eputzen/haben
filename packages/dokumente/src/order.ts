import { texts, type Language } from "./i18n.ts";
import { deliveryAddressData, recipientLines, senderLine } from "./anschrift.ts";
import { belegText, footerData, itemNumberColumn, renderQuotePdfData, showsCustomerNumber, showsGrossPrices, templateLabels } from "./pdf.ts";
import { headingField, lineNumbers } from "./positionen.ts";
import { quoteDetails, quotePdfData, type QuoteDocument } from "./quote.ts";
import { type MetaZeile, referenceMeta } from "./format.ts";
import type { Buyer, DeliveryAddress, InvoiceDocumentLine, Letterhead, OrderReferences, Seller } from "./types.ts";

/**
 * Auftragsbestätigung und Lieferschein: Begleitdokumente ohne Buchung und ohne E-Rechnung,
 * gesetzt mit derselben Vorlage wie Rechnung und Angebot.
 */

/** Auftragsbestätigung zum angenommenen Angebot: gleiche Positionen und Preise, Dank statt Gültigkeit */
export function confirmationPdfData(doc: QuoteDocument, date: string) {
  const t = texts(doc.language);
  const base = quotePdfData(doc);
  return {
    ...base,
    docTitle: `${t.confirmation} ${doc.number}`,
    title: t.confirmation,
    // Angebotsnummer, -datum und Gültigkeit ersetzt der Bezug aufs Angebot
    meta: [{ label: t.date_, value: t.date(date) }, { label: t.quoteRef, value: `${doc.number} (${t.date(doc.issueDate)})` }, ...quoteDetails(doc, t)],
    totals: { ...base.totals, gross: { ...base.totals.gross, label: showsGrossPrices(doc) ? t.inclVat(t.orderTotal) : t.orderTotal } },
    payment: t.confirmationText,
  };
}

export function buildConfirmationPdf(doc: QuoteDocument, date: string): Uint8Array {
  return renderQuotePdfData(confirmationPdfData(doc, date), date, doc);
}

export interface DeliveryNoteDocument extends Letterhead {
  /** Angebot oder Rechnung, auf die sich der Lieferschein bezieht */
  reference: { kind: "angebot" | "rechnung"; number: string; issueDate: string };
  /** ISO-Datum der Lieferung bzw. Leistung */
  deliveryDate: string;
  /** ISO-Datum des Beginns, wenn die Leistung über mehrere Tage geht (das Ende ist `deliveryDate`) */
  serviceFrom?: string;
  /** ISO-Datum des Lieferscheins */
  date: string;
  seller: Seller;
  buyer: Buyer;
  /** heading: Überschrift wie auf Rechnung und Angebot; Zwischensummen gibt es ohne Preise nicht (#2084) */
  lines: Pick<InvoiceDocumentLine, "position" | "itemNumber" | "description" | "detail" | "quantity" | "unit" | "heading" | "subtotalAfter">[];
  /** Nummern wie auf Angebot bzw. Rechnung (#2259); fehlt = durchgehend */
  groupedNumbering?: boolean;
  note?: string;
  language?: Language;
  /** Bestellnummer des Kunden und eigene Auftragsnummer aus Rechnung bzw. Angebot */
  references?: OrderReferences;
  /** Abweichende Lieferanschrift aus Rechnung bzw. Angebot (#913); fehlt = die des Käufers */
  deliveryAddress?: DeliveryAddress;
}

/** Lieferschein: Positionen mit Menge, ohne Preise, mit Feld für die Empfangsbestätigung */
export function deliveryNotePdfData(doc: DeliveryNoteDocument) {
  const { seller, buyer } = doc;
  const t = texts(doc.language);
  const numbers = lineNumbers(doc.lines, doc.groupedNumbering);
  const meta: MetaZeile[] = [
    { label: t.date_, value: t.date(doc.date) },
    // Wie auf Rechnung und Angebot: bei mehreren Tagen der Zeitraum, sonst der eine Tag
    doc.serviceFrom && doc.serviceFrom < doc.deliveryDate
      ? { label: t.servicePeriod, value: t.period(doc.serviceFrom, doc.deliveryDate) }
      : { label: t.deliveryDate, value: t.date(doc.deliveryDate) },
    { label: doc.reference.kind === "angebot" ? t.quoteRef : t.invoiceRef, value: `${doc.reference.number} (${t.date(doc.reference.issueDate)})` },
  ];
  if (showsCustomerNumber(doc)) meta.push({ label: t.customerNumber, value: buyer.kundennummer! });
  meta.push(...referenceMeta(doc.references, t));
  const delivery = deliveryAddressData(doc.deliveryAddress, t);
  meta.push(...delivery.meta);
  return {
    docTitle: `${t.deliveryNote} ${doc.reference.number}`,
    author: seller.name,
    title: t.deliveryNote,
    labels: templateLabels(t),
    reference: null,
    senderLine: senderLine(seller),
    recipient: recipientLines(buyer, t),
    deliveryAddress: delivery.deliveryAddress,
    meta,
    noPrices: true,
    ...itemNumberColumn(doc.lines, doc.options),
    lines: doc.lines.map((line, i) => ({
      ...headingField(line, numbers[i]),
      pos: numbers[i]!,
      itemNumber: line.itemNumber?.trim() ?? "",
      description: line.description,
      // Wie auf Rechnung und Angebot: der Text unter der Bezeichnung beschreibt, was geliefert wird
      ...belegText("detail", line.detail),
      quantity: t.quantity(line.quantity, line.unit),
      unitPrice: "",
      rate: "",
      net: "",
    })),
    totals: null,
    payment: null,
    signature: { text: t.received, label: t.signature },
    qr: null,
    taxNote: null,
    ...belegText("note", doc.note),
    ...footerData(seller, t, doc),
  };
}

export function buildDeliveryNotePdf(doc: DeliveryNoteDocument): Uint8Array {
  return renderQuotePdfData(deliveryNotePdfData(doc), doc.date, doc);
}
