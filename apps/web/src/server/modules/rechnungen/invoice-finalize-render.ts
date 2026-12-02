import { buildEInvoice } from "@haben/dokumente";
import type { schema, Tx } from "../../db/index.ts";
import type { openBooks } from "../buchhaltung/index.ts";
import { loadLetterhead, loadUnitCodes, withCustomLayout } from "../stammdaten/index.ts";
import { deductedRefs } from "./advance-deductions.ts";
import { rechnungMitPlatzhaltern } from "./beleg-platzhalter.ts";
import { documentFor } from "./invoice-document.ts";
import { invoiceDocumentTotals } from "./invoice-taxes.ts";
import type { Invoice } from "./invoices.ts";
import { type correctionRecalculation, withRecalculatedNets } from "./korrektur-neuberechnung.ts";
import { directDebitFor } from "./lastschrift.ts";
import { renderTimesheet, storeTimesheet } from "./stundennachweis.ts";

type DocumentArgs = Parameters<typeof documentFor>;

/**
 * Beleg, PDF und XML der Rechnung und ihr Stundennachweis (#417), alles vor dem ersten Schreiben (finalizeDraft); die
 * Datei des Nachweises liegt danach schon im Dateispeicher (storeTimesheet). Die Platzhalter in Einleitung und Hinweis
 * (#1334) löst der Beleg mit Nummer und Beträgen auf; so stehen sie auch in der Rechnung.
 */
export async function renderFinal(
  tx: Tx,
  invoice: Invoice,
  lines: (typeof schema.invoiceLines.$inferSelect)[],
  recalculated: Awaited<ReturnType<typeof correctionRecalculation>>,
  totals: DocumentArgs[3],
  parts: { seller: DocumentArgs[4]; buyer: DocumentArgs[5]; number: string; reference: DocumentArgs[7]; company: Awaited<ReturnType<typeof openBooks>> },
) {
  const { seller, buyer, number, reference, company } = parts;
  const doc = rechnungMitPlatzhaltern(
    documentFor(
      invoice,
      withRecalculatedNets(lines, recalculated),
      recalculated?.documentTotals ?? (await invoiceDocumentTotals(invoice.id, tx)),
      totals,
      seller,
      buyer,
      number,
      reference,
      await deductedRefs(lines, tx),
      await directDebitFor(invoice, company, tx),
      await loadUnitCodes(tx),
    ),
    company,
  );
  const letterhead = await loadLetterhead();
  const rendered = await withCustomLayout("rechnung", letterhead, (lh) => buildEInvoice({ ...doc, ...lh }));
  return { doc, rendered, nachweis: await storeTimesheet(tx, await renderTimesheet(tx, invoice.id, doc, letterhead)) };
}
