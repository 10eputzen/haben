import { invoiceRevenueShares, type Erloeswaehrung, type InvoiceRevenuePosition, type InvoiceTotals } from "@haben/core";
import { and, asc, eq, isNotNull, or } from "drizzle-orm";
import { schema, type Tx } from "../../db/index.ts";
import { prepareCostCenterCodes, type CostCenterAssignment } from "../kostenstellen/index.ts";
import { InvoiceError } from "./invoice-error.ts";
import { invoiceDocumentTotals, invoiceTotalsById } from "./invoice-taxes.ts";
import type { Invoice, InvoiceLine } from "./invoices.ts";

/** Die Buchung übernimmt feste Kennungen und die für die Festschreibung berechneten Nettobeträge. */
export async function kostenstellenErloesPositionen(
  tx: Tx,
  positionen: readonly InvoiceLine[],
  neueNettos?: readonly number[],
): Promise<InvoiceRevenuePosition[] | undefined> {
  if (!positionen.some(({ kost1Id, kost2Id }) => kost1Id || kost2Id)) return;
  const codes = await prepareCostCenterCodes(tx, positionen);
  return positionen.map((line, i) => ({
    taxRate: line.taxRate,
    net: neueNettos?.[i] ?? line.net,
    deductionOf: line.deductionOf,
    ...codes(line, { allowArchived: true }),
  }));
}

export async function hatRechnungskostenstellen(tx: Tx, rechnungId: string): Promise<boolean> {
  const zeilen = schema.invoiceLines;
  const [zuordnung] = await tx
    .select({ id: zeilen.id })
    .from(zeilen)
    .where(and(eq(zeilen.invoiceId, rechnungId), or(isNotNull(zeilen.kost1Id), isNotNull(zeilen.kost2Id))))
    .limit(1);
  return Boolean(zuordnung);
}

/** Beim reinen Austausch wird das ursprüngliche Journal wiederhergestellt. Die Erlöszuordnung bleibt gleich. */
export async function pruefeErsatzKostenstellen(
  tx: Tx,
  original: Invoice,
  positionen: readonly InvoiceRevenuePosition[] | undefined,
  summen: InvoiceTotals,
  waehrung?: Erloeswaehrung,
): Promise<void> {
  const zeilen = schema.invoiceLines;
  const originalZeilen = await tx.select().from(zeilen).where(eq(zeilen.invoiceId, original.id)).orderBy(asc(zeilen.position));
  const altePositionen = await kostenstellenErloesPositionen(tx, originalZeilen);
  if (!altePositionen && !positionen) return;
  const originalSummen = (await invoiceTotalsById([original.id], tx)).get(original.id)!;
  const altWaehrung =
    original.currency !== "EUR" && original.exchangeRate
      ? { kurs: original.exchangeRate, original: (await invoiceDocumentTotals(original.id, tx)).taxes }
      : undefined;
  if (zugeordneteErloese(altePositionen, originalSummen, altWaehrung) !== zugeordneteErloese(positionen, summen, waehrung)) {
    throw new InvoiceError("Die Erlöse je Kostenstelle müssen beim Rechnungsaustausch unverändert bleiben.");
  }
}

function zugeordneteErloese(positionen: readonly InvoiceRevenuePosition[] | undefined, summen: InvoiceTotals, waehrung?: Erloeswaehrung): string {
  if (!positionen) return "[]";
  const anteile = Array.from(invoiceRevenueShares(positionen, summen.taxes, waehrung), ([satz, erloese]) =>
    erloese.flatMap(({ kost1, kost2, betrag }) => (kost1 || kost2 ? [JSON.stringify([satz, kost1 ?? null, kost2 ?? null, betrag])] : [])),
  );
  return JSON.stringify(anteile.flat().sort());
}

/** Bereits gewählte Kostenstellen bleiben auch nach ihrer Archivierung an der Rechnung oder ihrer Korrektur. */
export async function pruefeRechnungskostenstellen(tx: Tx, positionen: readonly CostCenterAssignment[], bisherigeRechnung: string | null) {
  const zugeordnet = positionen.filter(({ kost1Id, kost2Id }) => kost1Id || kost2Id);
  if (!zugeordnet.length) return;
  const zeilen = schema.invoiceLines;
  const bisher = bisherigeRechnung
    ? await tx.select({ kost1Id: zeilen.kost1Id, kost2Id: zeilen.kost2Id }).from(zeilen).where(eq(zeilen.invoiceId, bisherigeRechnung))
    : [];
  const alteKost1 = new Set(bisher.map(({ kost1Id }) => kost1Id));
  const alteKost2 = new Set(bisher.map(({ kost2Id }) => kost2Id));
  const codes = await prepareCostCenterCodes(tx, zugeordnet);
  for (const zeile of zugeordnet) {
    const { kost1Id, kost2Id } = zeile;
    codes(zeile, {
      previous: { kost1Id: alteKost1.has(kost1Id ?? null) ? kost1Id : null, kost2Id: alteKost2.has(kost2Id ?? null) ? kost2Id : null },
    });
  }
}
