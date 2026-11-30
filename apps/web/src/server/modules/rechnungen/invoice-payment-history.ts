import type { Cents } from "@haben/core";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "../../db/index.ts";
import { invoicePaymentGroup } from "./advance-payment-group.ts";

export interface InvoicePayment {
  id: string;
  date: string;
  amount: Cents;
  /** bank: Zuordnung eines Bankumsatzes; bar: Bareinnahme im Kassenbuch */
  via: "bank" | "bar";
  text: string;
  /** Nur bar: Nummer der Zeile im Kassenbuch */
  cashNumber: number | null;
  /** Nur Bank: der Umsatz, auf den die Rechnung verlinkt (#1855) */
  transactionId: string | null;
  reversed: boolean;
}

/** Zahlungen auf eine Rechnung, über die Bank und bar, ohne Gegenzeilen, mit Merker „storniert“ bzw. „aufgehoben“ */
export async function invoicePaymentList(invoiceId: string, q: Db | Tx = db): Promise<InvoicePayment[]> {
  return paymentList("invoiceId", await invoicePaymentGroup(invoiceId, q), q);
}

/**
 * Zahlungen auf einen Eingangsbeleg (#2187): dieselben Zeilen, aber nur, was noch gilt, und der Betrag aus Sicht des
 * Belegs. Die Abbuchung −119,00 bezahlt einen Beleg über 119,00; die Erstattung einer Gutschrift steht mit Minus wie sie.
 * Andere Teile einer Aufteilung hängen an ihrem eigenen Beleg und erscheinen dort.
 */
export async function documentPaymentList(documentId: string, q: Db | Tx = db): Promise<InvoicePayment[]> {
  return (await paymentList("documentId", [documentId], q)).filter((p) => !p.reversed).map((p) => ({ ...p, amount: -p.amount }));
}

/** Zuordnungen und Kassenzeilen auf die Vorgänge, ohne Gegenzeilen, nach Datum; aufgehobene bzw. stornierte mit Merker */
async function paymentList(column: "invoiceId" | "documentId", ids: string[], q: Db | Tx): Promise<InvoicePayment[]> {
  const allocations = await q
    .select({
      id: schema.allocations.id,
      transactionId: schema.allocations.transactionId,
      date: schema.bankTransactions.bookingDate,
      amount: schema.allocations.amount,
      text: schema.bankTransactions.counterpartyName,
      reversesId: schema.allocations.reversesId,
    })
    .from(schema.allocations)
    .innerJoin(schema.bankTransactions, eq(schema.bankTransactions.id, schema.allocations.transactionId))
    .where(inArray(schema.allocations[column], ids))
    .orderBy(asc(schema.allocations.createdAt));
  const cash = await q.select().from(schema.cashEntries).where(inArray(schema.cashEntries[column], ids)).orderBy(asc(schema.cashEntries.number));
  const reversed = new Set([...allocations, ...cash].flatMap((r) => (r.reversesId ? [r.reversesId] : [])));
  const payments: InvoicePayment[] = [
    ...allocations
      .filter((a) => !a.reversesId)
      .map((a) => ({
        id: a.id,
        date: a.date,
        amount: a.amount,
        via: "bank" as const,
        text: a.text,
        cashNumber: null,
        transactionId: a.transactionId,
        reversed: reversed.has(a.id),
      })),
    ...cash
      .filter((c) => !c.reversesId)
      .map((c) => ({
        id: c.id,
        date: c.date,
        amount: c.amount,
        via: "bar" as const,
        text: c.text,
        cashNumber: c.number,
        transactionId: null,
        reversed: reversed.has(c.id),
      })),
  ];
  return payments.sort((a, b) => a.date.localeCompare(b.date));
}
