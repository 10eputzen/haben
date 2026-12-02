import type { InvoiceTotals } from "./invoice.ts";
import { verteileErloesabzug, type KostenstellenBetrag } from "./invoice-revenue.ts";
import { ACCOUNTS, type Kontenrahmen, type Versteuerung } from "./kontenplan.ts";
import type { Cents } from "./money.ts";
import { revenueTaxCode, side, vatRate, type PostingLine, type TaxCode } from "./posting.ts";
import { paidTaxShares, type TaxShare } from "./steueranteile.ts";
import type { TaxTreatment } from "./treatment.ts";

/**
 * Ausbuchung des Rests einer Rechnung oder eines Belegs: § 17 UStG (Entgelt hat sich geändert bzw. ist uneinbringlich)
 * oder die Kursdifferenz einer Zahlung auf eine Rechnung bzw. einen Beleg in Fremdwährung (ohne Umsatzsteuer)
 */
export const WRITE_OFF_KINDS = {
  skonto: "Skonto gewährt",
  forderungsausfall: "Forderungsausfall",
  skontoErhalten: "Skonto erhalten",
  kursdifferenz: "Kursdifferenz",
} as const;

export type WriteOffKind = keyof typeof WRITE_OFF_KINDS;

/** Die bereits gebuchte Nettoaufteilung. Sie gilt auch für Neutralisierung und Aufhebung. */
export interface WriteOffTaxShare extends TaxShare {
  kostenstellen?: KostenstellenBetrag[];
}

export function teileAusbuchungNachKostenstellen(
  shares: WriteOffTaxShare[],
  treatment: TaxTreatment,
  kostenstellen?: ReadonlyMap<TaxCode | null, readonly KostenstellenBetrag[]>,
): WriteOffTaxShare[] {
  if (!kostenstellen) return shares;
  return shares.map((share) => {
    const { rate, base } = share;
    const grundlagen = kostenstellen.get(revenueTaxCode(rate, treatment));
    // Nach Korrekturen können Restgewichte gegenläufig sein. Ein solcher Anteil bleibt unzugeordnet.
    if (!base || !grundlagen?.some(({ kost1, kost2, betrag }) => (kost1 || kost2) && betrag !== 0) || grundlagen.some(({ betrag }) => betrag * base < 0)) {
      return share;
    }
    const abzug = verteileErloesabzug(
      base,
      grundlagen.map(({ betrag }) => betrag),
    );
    return { ...share, kostenstellen: grundlagen.map(({ kost1, kost2 }, i) => ({ kost1, kost2, betrag: abzug[i]! })) };
  });
}

/**
 * Rest einer Rechnung ausbuchen, amount mit dem Vorzeichen einer Zahlung (Rechnung positiv): Erlösschmälerung
 * bzw. Forderungsverlust und Umsatzsteuer an Forderungen, je Steuersatz anteilig wie bei einer Teilzahlung.
 * Die Umsatzsteuer mindert sich bei Soll-Versteuerung auf dem Umsatzsteuerkonto, bei Ist auf „nicht fällig“,
 * denn fällig wird dort nur, was bezahlt wird.
 */
export function invoiceWriteOffPosting(
  kind: "skonto" | "forderungsausfall",
  totals: InvoiceTotals,
  amount: Cents,
  kontenrahmen: Kontenrahmen,
  versteuerung: Versteuerung,
  treatment: TaxTreatment = "regulaer",
  shares: WriteOffTaxShare[] = paidTaxShares(totals, amount),
  kostenstellen?: ReadonlyMap<TaxCode | null, readonly KostenstellenBetrag[]>,
): PostingLine[] {
  const accounts = ACCOUNTS[kontenrahmen];
  const expense = kind === "skonto" ? accounts.skontiGewaehrt : accounts.forderungsverluste;
  const lines: PostingLine[] = [side(accounts.forderungen, amount, false, null)];
  for (const [index, { rate, base, tax, kostenstellen: abzug }] of teileAusbuchungNachKostenstellen(shares, treatment, kostenstellen).entries()) {
    const code = revenueTaxCode(rate, treatment);
    if (base !== 0) {
      if (abzug) {
        lines.push(
          ...abzug.map(({ kost1, kost2, betrag }) => ({
            ...side(expense, betrag, true, code),
            kost1,
            kost2,
            euerGruppierung: index,
          })),
        );
      } else lines.push(side(expense, base, true, code));
    }
    if (tax !== 0) lines.push(side((versteuerung === "ist" ? accounts.ustNichtFaellig : accounts.ust)[vatRate(rate)], tax, true, code));
  }
  return lines.filter((line) => line.debit !== 0 || line.credit !== 0);
}
