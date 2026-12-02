import {
  distribute,
  discountedLineAmount,
  discountFromColumns,
  invoiceRevenueShares,
  netOf,
  type Erloeswaehrung,
  type InvoiceRevenuePosition,
  type InvoiceTotals,
  type Kontenrahmen,
  type PostingLine,
} from "@haben/core";
import { splitEntry } from "@haben/import";
import { and, asc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { schema, type Db, type Tx } from "../../db/index.ts";
import { prepareCostCenterCodes, type CostCenterAssignment } from "../kostenstellen/index.ts";
import { deductionIds } from "./advance-deductions.ts";
import { InvoiceError } from "./invoice-error.ts";
import { invoiceDocumentTotals, invoiceTotalsById } from "./invoice-taxes.ts";
import type { Invoice, InvoiceLine } from "./invoices.ts";

export function pruefeKostenstellenBelegart(beleg: Pick<Invoice, "variant" | "advanceType">): void {
  if (beleg.variant === "abschlag" && beleg.advanceType !== "teilleistung") {
    throw new InvoiceError("Kostenstellen an Anzahlungsanforderungen werden noch nicht unterstützt.");
  }
}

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

/** Die Abzugszeilen bleiben auf dem Beleg unverändert. Im Journal mindern sie dieselben Kostenstellen wie die erbrachte Teilleistung. */
export async function kostenstellenAbzuege(
  tx: Tx,
  positionen: InvoiceRevenuePosition[] | undefined,
  summen: InvoiceTotals,
  bruttozeilen?: readonly InvoiceLine[],
): Promise<InvoiceRevenuePosition[] | undefined> {
  if (!positionen) return undefined;
  const ids = deductionIds(positionen);
  if (!ids.length) return positionen;
  const t = schema.invoices;
  const teilleistungen = await tx.select({ id: t.id, advanceType: t.advanceType, priceMode: t.priceMode }).from(t).where(inArray(t.id, ids));
  if (teilleistungen.length !== ids.length || teilleistungen.some(({ advanceType }) => advanceType !== "teilleistung")) {
    throw new InvoiceError("Kostenstellen an Schlussrechnungen mit einer abgezogenen Anzahlungsanforderung werden noch nicht unterstützt.");
  }
  const gebucht = await gebuchteErloesPositionen(tx, ids);
  const steuern = await invoiceTotalsById(ids, tx);
  const aufteilungen = new Map(
    teilleistungen.map(({ id, priceMode }) => {
      const positionen = gebucht.get(id) ?? [];
      const taxes = steuern.get(id)!.taxes;
      const brutto = Boolean(bruttozeilen && priceMode === "brutto");
      return [id, { brutto, anteile: brutto ? bruttoAbschlagsanteile(positionen, taxes) : invoiceRevenueShares(positionen, taxes) }];
    }),
  );
  const nettoJeZeile = bruttozeilen ? positionen.map((zeile, i) => ({ ...zeile, net: nettoBruttozeile(bruttozeilen[i]!) })) : positionen;
  const erloese = nettoJeZeile.flatMap((zeile) => {
    const aufteilung = zeile.deductionOf ? aufteilungen.get(zeile.deductionOf) : undefined;
    const teile = aufteilung?.anteile.get(zeile.taxRate);
    if (!teile?.some(({ kost1, kost2 }) => kost1 || kost2)) return [zeile];
    const gewichte = teile.map(({ betrag }) => betrag);
    const basis = gewichte.reduce((summe, betrag) => summe + betrag, 0);
    if (!basis) return [zeile];
    const vorzeichen = Math.sign(zeile.net) * Math.sign(basis);
    const rundung = aufteilung?.brutto ? [] : distribute(zeile.net - vorzeichen * basis, gewichte);
    return teile.map(({ kost1, kost2, betrag }, i) => ({ ...zeile, net: vorzeichen * betrag + (rundung[i] ?? 0), kost1, kost2 }));
  });
  if (bruttozeilen) erloese.push(...bruttorundungSchlussrest(positionen, erloese, ids[0]!));
  const jeSatz = invoiceRevenueShares(erloese, summen.taxes);
  if (summen.taxes.some(({ rate, base }) => jeSatz.get(rate)?.some(({ betrag }) => betrag * Math.sign(base) <= 0))) {
    throw new InvoiceError("Der Abzug übersteigt den Betrag einer Kostenstelle. Ordne die Gesamtleistung derselben Kostenstelle wie die Teilleistung zu.");
  }
  return erloese;
}

type Bruttozeile = Pick<InvoiceLine, "quantity" | "unitPrice" | "taxRate" | "discountPercent" | "discountAmount">;

function nettoBruttozeile(zeile: Bruttozeile): number {
  const betrag = discountedLineAmount({ ...zeile, discount: discountFromColumns(zeile.discountPercent, zeile.discountAmount) });
  return netOf(betrag, zeile.taxRate, "brutto");
}

/** Die Rundung des Abschlags ist schon gebucht. Für den Schlussrest vergleichen wir die Einzelnettos beider Belege vor Rundung. */
function bruttoAbschlagsanteile(positionen: readonly GebuchteErloesPosition[], steuern: InvoiceTotals["taxes"]) {
  const rundung = new Map<number, number>();
  const netto = positionen.map(({ einzelnetto, ...zeile }) => {
    rundung.set(zeile.taxRate, (rundung.get(zeile.taxRate) ?? 0) + zeile.net - einzelnetto);
    return { ...zeile, net: einzelnetto };
  });
  return invoiceRevenueShares(
    netto,
    steuern.map(({ rate, base, tax }) => ({ rate, base: base - (rundung.get(rate) ?? 0), tax })),
  );
}

/** Die Bruttorundung je Steuersatz betrifft den offenen Nettoerlös. Vollständig abgezogene Kostenstellen bleiben ausgeglichen. */
function bruttorundungSchlussrest(
  gespeichert: readonly InvoiceRevenuePosition[],
  mitAbzuegen: readonly InvoiceRevenuePosition[],
  deductionOf: string,
): InvoiceRevenuePosition[] {
  const summen = new Map<number, { rate: number; base: number; tax: 0; rundung: number }>();
  for (const { taxRate, net } of gespeichert) {
    const summe = summen.get(taxRate) ?? { rate: taxRate, base: 0, tax: 0, rundung: 0 };
    summe.rundung += net;
    summen.set(taxRate, summe);
  }
  for (const { taxRate, net } of mitAbzuegen) {
    const summe = summen.get(taxRate)!;
    summe.base += net;
    summe.rundung -= net;
  }
  const anteile = invoiceRevenueShares(mitAbzuegen, [...summen.values()]);
  return [...summen.values()].flatMap(({ rate, base, rundung }) => {
    if (!rundung) return [];
    const rest = anteile.get(rate)?.filter(({ betrag }) => Math.sign(betrag) === Math.sign(base)) ?? [];
    if (!rest.length) return [{ taxRate: rate, net: rundung, deductionOf }];
    const rundungen = distribute(
      rundung,
      rest.map(({ betrag }) => betrag),
    );
    // Wie die Abzugszeilen zählt die Rundung nicht zur Grundlage des Gesamtrabatts.
    return rest.map(({ kost1, kost2 }, i) => ({ taxRate: rate, net: rundungen[i]!, kost1, kost2, deductionOf }));
  });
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

type GebuchteErloesPosition = InvoiceRevenuePosition & { einzelnetto: number };

/** Die Bilanzabgrenzung liest nur festgeschriebene Positionen und unveränderliche Kennungen, auch für archivierte Kostenstellen. */
export async function gebuchteErloesPositionen(q: Db | Tx, invoiceIds: string[]): Promise<Map<string, GebuchteErloesPosition[]>> {
  const zeilen = schema.invoiceLines;
  const kost1 = alias(schema.costCenters, "kost1");
  const kost2 = alias(schema.costCenters, "kost2");
  const rows = await q
    .select({
      invoiceId: zeilen.invoiceId,
      net: zeilen.net,
      taxRate: zeilen.taxRate,
      kost1: kost1.code,
      kost2: kost2.code,
      quantity: zeilen.quantity,
      unitPrice: zeilen.unitPrice,
      discountPercent: zeilen.discountPercent,
      discountAmount: zeilen.discountAmount,
    })
    .from(zeilen)
    .leftJoin(kost1, eq(kost1.id, zeilen.kost1Id))
    .leftJoin(kost2, eq(kost2.id, zeilen.kost2Id))
    .where(inArray(zeilen.invoiceId, invoiceIds))
    .orderBy(asc(zeilen.position));
  const grouped = new Map<string, GebuchteErloesPosition[]>();
  for (const row of rows) {
    const { invoiceId, net, taxRate, kost1, kost2 } = row;
    const position = { net, taxRate, kost1, kost2, einzelnetto: nettoBruttozeile(row) };
    const positions = grouped.get(invoiceId);
    if (positions) positions.push(position);
    else grouped.set(invoiceId, [position]);
  }
  return grouped;
}

export function pruefeKostenstellenDatev(date: string, description: string, lines: PostingLine[], kontenrahmen: Kontenrahmen): void {
  if (!lines.some((line) => line.kost1 || line.kost2)) return;
  try {
    splitEntry({ date, description, lines, voucher: "", locked: false }, kontenrahmen);
  } catch (error) {
    throw new InvoiceError(error instanceof Error ? error.message : "Die Erlösaufteilung lässt sich nicht nach DATEV exportieren.");
  }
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
