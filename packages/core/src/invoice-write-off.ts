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
  shares: TaxShare[] = paidTaxShares(totals, amount),
  kostenstellen?: ReadonlyMap<TaxCode | null, readonly KostenstellenBetrag[]>,
): PostingLine[] {
  const accounts = ACCOUNTS[kontenrahmen];
  const expense = kind === "skonto" ? accounts.skontiGewaehrt : accounts.forderungsverluste;
  const lines: PostingLine[] = [side(accounts.forderungen, amount, false, null)];
  for (const [index, { rate, base, tax }] of shares.entries()) {
    const code = revenueTaxCode(rate, treatment);
    if (base !== 0) {
      const grundlagen = kostenstellen?.get(code);
      // Nach einer nicht zugeordneten Korrektur können die Restgewichte gegenläufig sein.
      // Der Abzug bleibt dann ohne Kostenstelle, statt dort einen umgekehrten Abzug zu erzeugen.
      if (grundlagen?.some(({ kost1, kost2, betrag }) => (kost1 || kost2) && betrag !== 0) && grundlagen.every(({ betrag }) => betrag * base >= 0)) {
        const abzug = verteileErloesabzug(
          base,
          grundlagen.map(({ betrag }) => betrag),
        );
        lines.push(
          ...grundlagen.map(({ kost1, kost2 }, i) => ({
            ...side(expense, abzug[i]!, true, code),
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
