import {
  invoicePosting,
  istAnlagenabgangKonto,
  istRechnungsErloesKonto,
  legacyCorrectionPosting,
  type Erloeswaehrung,
  type InvoiceRevenuePosition,
  type InvoiceTotals,
  type Kontenrahmen,
  type PostingLine,
} from "@haben/core";
import { splitEntry } from "@haben/import";
import { and, eq } from "drizzle-orm";
import { schema, type Db, type Tx } from "../../db/index.ts";
import { type openBooks, post, reverseLinesIn } from "../buchhaltung/index.ts";
import { advanceInvoicePosting } from "./advance-invoice.ts";
import { InvoiceError } from "./invoice-error.ts";
import { normalReplacementId } from "./invoice-replacement.ts";
import { invoicePostingMode, invoiceVatDate } from "./invoice-tax.ts";
import type { Invoice } from "./invoices.ts";

/** Die Rechnung dokumentiert dieselbe Leistung. Nur die bereits gebuchten Zeilen ihres Papierstornos ausgleichen. */
async function restorePaperCancellation(tx: Tx, books: Awaited<ReturnType<typeof openBooks>>, replacementId: string, replacedId: string, description: string) {
  const { invoices, journalEntries, journalLines } = schema;
  const entries = await tx
    .select({ entry: journalEntries })
    .from(invoices)
    .innerJoin(journalEntries, and(eq(journalEntries.sourceType, "invoice"), eq(journalEntries.sourceId, invoices.id)))
    .where(and(eq(invoices.correctsId, replacedId), eq(invoices.kind, "storno"), eq(invoices.status, "final")));
  for (const { entry } of entries) {
    const lines = await tx.select().from(journalLines).where(eq(journalLines.entryId, entry.id));
    await post(tx, books, {
      date: entry.date,
      description: `Rechnungsaustausch · ${description}`,
      sourceType: "invoice",
      sourceId: replacementId,
      reversesId: entry.id,
      lines: reverseLinesIn(
        entry.kontenrahmen as Kontenrahmen,
        books.kontenrahmen,
        lines.map((line) => ({
          account: line.account,
          debit: line.debit,
          credit: line.credit,
          taxCode: line.taxCode as PostingLine["taxCode"],
          basis: line.basis,
          kost1: line.kost1,
          kost2: line.kost2,
          euerGruppierung: line.euerGruppierung,
        })),
      ),
    });
  }
}

/** Bucht die festgeschriebene Rechnung: Abschläge mit Verfahren „deferred“ eigens, sonst Erlös und Umsatzsteuer */
export async function postInvoice(
  tx: Tx,
  invoice: Invoice,
  totals: InvoiceTotals,
  company: Awaited<ReturnType<typeof openBooks>>,
  corrects: Invoice | undefined,
  description: string,
  positionen?: readonly InvoiceRevenuePosition[],
  waehrung?: Erloeswaehrung,
): Promise<void> {
  const replacedId = normalReplacementId(invoice);
  if (replacedId) return restorePaperCancellation(tx, company, invoice.id, replacedId, description);
  const versteuerung = await invoicePostingMode(invoice, tx);
  const assetDisposal = await alsAnlagenverkauf(tx, invoice, corrects);
  const altUebernahme = invoice.advanceAccounting !== "deferred" && (await correctsLegacyInvoice(tx, corrects));
  if (positionen && altUebernahme) {
    throw new InvoiceError("Die Kostenstellen dieser Rechnungspositionen lassen sich bei Altübernahmen noch nicht buchen.");
  }
  const bookings =
    invoice.advanceAccounting === "deferred"
      ? await advanceInvoicePosting(invoice, totals, company.kontenrahmen, tx, assetDisposal, positionen)
      : [
          {
            date: await invoiceVatDate(invoice, tx),
            // Übernommene Erlöse stehen in den alten Büchern; auch spätere Korrektur-Stornos folgen deren Ursprung.
            lines: altUebernahme
              ? legacyCorrectionPosting(totals, company.kontenrahmen, versteuerung)
              : invoicePosting(totals, company.kontenrahmen, versteuerung, invoice.taxTreatment, assetDisposal, positionen, waehrung),
          },
        ];
  if (positionen && bookings.length === 0) {
    throw new InvoiceError("Diese Rechnung erzeugt keine Erlösbuchung mit Kostenstellen. Die Zuordnung kann noch nicht festgeschrieben werden.");
  }
  for (const { date, lines } of bookings) {
    if (!lines.length) continue;
    if (lines.some((line) => line.kost1 || line.kost2)) {
      try {
        splitEntry({ date, description, lines, voucher: "", locked: false }, company.kontenrahmen);
      } catch (error) {
        throw new InvoiceError(error instanceof Error ? error.message : "Die Erlösaufteilung lässt sich nicht nach DATEV exportieren.");
      }
    }
    await post(tx, company, { date, description, sourceType: "invoice", sourceId: invoice.id, lines });
  }
}

/**
 * Bucht die Rechnung auf die Verkaufskonten einer Anlage (#2022)? Eine neue nach ihrem Kennzeichen „Verkauf aus dem
 * Anlagevermögen“. Storno und Korrektur folgen den Konten der Rechnung, die sie korrigieren: Vor #2022 buchte eine Rechnung
 * mit dem Kennzeichen auf das normale Erlöskonto, ihr Storno muss es dort ausgleichen. Ohne Erlös in der Buchung (etwa ein
 * Abschlag, dessen Plan die Buchung ersetzt) zählt das Kennzeichen.
 */
async function alsAnlagenverkauf(tx: Tx, invoice: Invoice, corrects: Invoice | undefined): Promise<boolean> {
  const kennzeichen = invoice.taxDetails?.assetDisposal ?? false;
  if (!corrects) return kennzeichen;
  const { journalEntries, journalLines } = schema;
  const lines = await tx
    .select({ account: journalLines.account, kontenrahmen: journalEntries.kontenrahmen })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
    .where(and(eq(journalEntries.sourceType, "invoice"), eq(journalEntries.sourceId, corrects.id)));
  if (lines.some((l) => istAnlagenabgangKonto(l.kontenrahmen as Kontenrahmen, l.account))) return true;
  if (lines.some((l) => istRechnungsErloesKonto(l.kontenrahmen as Kontenrahmen, l.account))) return false;
  return kennzeichen;
}

/** Korrigiert die Rechnung (über Korrekturen hinweg) eine aus Lexoffice übernommene? Dann gehören ihre Erlöse zu den alten Büchern */
async function correctsLegacyInvoice(q: Db | Tx, corrects: Invoice | undefined): Promise<boolean> {
  let current = corrects;
  for (let depth = 0; current && depth < 20; depth++) {
    if (current.lexofficeVoucherId) return true;
    if (!current.correctsId) return false;
    [current] = await q.select().from(schema.invoices).where(eq(schema.invoices.id, current.correctsId));
  }
  return false;
}
