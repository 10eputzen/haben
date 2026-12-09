import { invoiceRevenueShares, schlussErloesPositionen, type Erloeswaehrung, type InvoiceRevenuePosition, type InvoiceTotals } from "@haben/core";
import { and, asc, eq, isNotNull, or } from "drizzle-orm";
import { schema, type Db, type Tx } from "../../db/index.ts";
import { prepareCostCenterCodes, type CostCenterAssignment } from "../kostenstellen/index.ts";

import { InvoiceError } from "./invoice-error.ts";
import { invoiceDocumentTotals, invoiceTotalsById } from "./invoice-taxes.ts";
import type { CorrectionRecalculation } from "./korrektur-neuberechnung.ts";
import type { Invoice, InvoiceLine } from "./invoices.ts";

const zeilen = schema.invoiceLines;

/** Die Kennung und Dimension sind unveränderlich. Archivierte Zuordnungen bleiben buchbar. */
export async function kostenstellenErloesPositionen(
  tx: Db | Tx,
  positionen: readonly InvoiceLine[],
  neueNettos?: readonly number[],
): Promise<InvoiceRevenuePosition[] | undefined> {
  if (!positionen.some(({ kost1Id, kost2Id }) => kost1Id || kost2Id)) return;
  const codes = await prepareCostCenterCodes(tx, positionen, false);
  return positionen.map((line, i) => ({
    taxRate: line.taxRate,
    net: neueNettos?.[i] ?? line.net,
    deductionOf: line.deductionOf,
    ...codes(line, { allowArchived: true }),
  }));
}

export async function kostenstellenFuerBuchung(
  tx: Tx,
  invoice: Invoice,
  lines: readonly InvoiceLine[],
  totals: InvoiceTotals,
  replacement: Invoice | null | undefined,
  recalculated: CorrectionRecalculation | null,
) {
  const positionen = await kostenstellenErloesPositionen(tx, lines, recalculated?.lineNets);
  const waehrung =
    positionen && invoice.currency !== "EUR" && invoice.exchangeRate
      ? { kurs: invoice.exchangeRate, original: (recalculated?.documentTotals ?? (await invoiceDocumentTotals(invoice.id, tx))).taxes }
      : undefined;
  let ersetzt = replacement;
  if (!ersetzt && invoice.variant === "schluss" && invoice.replacesInvoiceId) {
    [ersetzt] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoice.replacesInvoiceId));
  }
  if (ersetzt) await pruefeErsatzKostenstellen(tx, ersetzt, positionen, totals, waehrung);
  if (positionen && invoice.kind === "rechnung" && invoice.variant === "schluss") {
    return { positionen: (await schlussKostenstellen(tx, positionen, totals)).get(null), waehrung: undefined };
  }
  return { positionen, waehrung };
}

export async function schlussKostenstellen(q: Db | Tx, positionen: readonly InvoiceRevenuePosition[], summen: InvoiceTotals) {
  const ids = [...new Set(positionen.flatMap((zeile) => (zeile.deductionOf ? [zeile.deductionOf] : [])))];
  const abgeschlagen = await invoiceTotalsById(ids, q);
  const abzuege = new Map(ids.map((id) => [id, abgeschlagen.get(id)!.taxes] as const));
  return schlussErloesPositionen(positionen, summen.taxes, abzuege);
}

export async function rechnungskostenstellenAusBestand(q: Db | Tx, rechnung: Invoice, summen: InvoiceTotals) {
  const positionen = await q.select().from(zeilen).where(eq(zeilen.invoiceId, rechnung.id)).orderBy(asc(zeilen.position));
  const zugeordnet = await kostenstellenErloesPositionen(q, positionen);
  if (!zugeordnet) return;
  const waehrung =
    rechnung.currency !== "EUR" && rechnung.exchangeRate
      ? { kurs: rechnung.exchangeRate, original: (await invoiceDocumentTotals(rechnung.id, q)).taxes }
      : undefined;
  return { positionen: zugeordnet, summen, waehrung };
}

export async function nettoErloesPositionen(q: Db | Tx, rechnung: Invoice, summen: InvoiceTotals): Promise<InvoiceRevenuePosition[] | undefined> {
  const daten = await rechnungskostenstellenAusBestand(q, rechnung, summen);
  if (!daten) return;
  const erloese = invoiceRevenueShares(daten.positionen, summen.taxes, daten.waehrung);
  return [...erloese].flatMap(([taxRate, teile]) => teile.map(({ betrag, ...kostenstellen }) => ({ taxRate, net: betrag, ...kostenstellen })));
}

export async function hatRechnungskostenstellen(tx: Tx, rechnungId: string): Promise<boolean> {
  const [zuordnung] = await tx
    .select({ id: zeilen.id })
    .from(zeilen)
    .where(and(eq(zeilen.invoiceId, rechnungId), or(isNotNull(zeilen.kost1Id), isNotNull(zeilen.kost2Id))))
    .limit(1);
  return Boolean(zuordnung);
}

/** Die Buchung eines reinen Belegaustauschs stellt den aufgehobenen Erlös wieder her. */
export async function pruefeErsatzKostenstellen(
  tx: Tx,
  original: Invoice,
  positionen: readonly InvoiceRevenuePosition[] | undefined,
  summen: InvoiceTotals,
  waehrung?: Erloeswaehrung,
): Promise<void> {
  const alt = await tx.select().from(zeilen).where(eq(zeilen.invoiceId, original.id)).orderBy(asc(zeilen.position));
  const altePositionen = await kostenstellenErloesPositionen(tx, alt);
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
export async function pruefeRechnungskostenstellen(
  tx: Tx,
  positionen: readonly CostCenterAssignment[],
  vorgabe: CostCenterAssignment,
  bisherigeRechnung: string | null,
) {
  const zugeordnet = positionen.filter(({ kost1Id, kost2Id }) => kost1Id || kost2Id);
  if (!zugeordnet.length && !vorgabe.kost1Id && !vorgabe.kost2Id) return;
  const bisher = bisherigeRechnung
    ? await tx.select({ kost1Id: zeilen.kost1Id, kost2Id: zeilen.kost2Id }).from(zeilen).where(eq(zeilen.invoiceId, bisherigeRechnung))
    : [];
  const [alteVorgabe] = bisherigeRechnung
    ? await tx
        .select({ kost1Id: schema.invoices.defaultKost1Id, kost2Id: schema.invoices.defaultKost2Id })
        .from(schema.invoices)
        .where(eq(schema.invoices.id, bisherigeRechnung))
    : [];
  const alteKost1 = new Set(bisher.map(({ kost1Id }) => kost1Id));
  const alteKost2 = new Set(bisher.map(({ kost2Id }) => kost2Id));
  const codes = await prepareCostCenterCodes(tx, [...zugeordnet, vorgabe]);
  codes(vorgabe, { previous: alteVorgabe });
  for (const zeile of zugeordnet) {
    const { kost1Id, kost2Id } = zeile;
    codes(zeile, {
      previous: { kost1Id: alteKost1.has(kost1Id ?? null) ? kost1Id : null, kost2Id: alteKost2.has(kost2Id ?? null) ? kost2Id : null },
    });
  }
}
