import { computeInvoice, discountFromColumns } from "@haben/core";
import { asc, eq } from "drizzle-orm";
import { schema, type Db, type Tx } from "../../db/index.ts";
import { lineInputOf } from "./invoice-drafts.ts";
import { correctionBasis, correctionTaxes, type CorrectionBasis } from "./invoice-taxes.ts";
import type { Invoice, InvoiceLine } from "./invoices.ts";

/**
 * Steuerzeilen eines Korrekturentwurfs, wie das Festschreiben sie jetzt rechnet: aus der Differenz zum Gesamtstand der
 * Rechnung und ihrer festgeschriebenen Korrekturen (#2079). Der gespeicherte Stand des Entwurfs kann davon abweichen,
 * wenn seit dem Speichern eine andere Korrektur festgeschrieben wurde. Ohne `rows` liest sie die Positionen selbst.
 */
export async function korrekturAusGesamtstand(q: Db | Tx, invoice: Invoice, rows?: InvoiceLine[]) {
  const positionen =
    rows ?? (await q.select().from(schema.invoiceLines).where(eq(schema.invoiceLines.invoiceId, invoice.id)).orderBy(asc(schema.invoiceLines.position)));
  const lines = positionen.map((line) => ({ ...lineInputOf(line), ...(line.deductionOf ? { deductionOf: line.deductionOf } : {}) }));
  const own = computeInvoice(lines, invoice.priceMode, discountFromColumns(invoice.discountPercent, invoice.discountAmount));
  const basis: CorrectionBasis = await correctionBasis(q, invoice.correctsId!, invoice.id);
  return { basis, ...correctionTaxes(own, lines, invoice.priceMode, basis, invoice.currency, invoice.exchangeRate) };
}
