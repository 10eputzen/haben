import type { TaxBreakdown } from "./invoice.ts";
import type { BasisPoints, Cents } from "./money.ts";
import { distribute } from "./rabatt.ts";

type Kostenstellen = { kost1?: string | null; kost2?: string | null };
export type KostenstellenBetrag = Kostenstellen & { betrag: Cents };

/** Positionsnetto in EUR-Cent nach Positionsrabatt, vor Gesamtrabatt. */
export interface InvoiceRevenuePosition extends Kostenstellen {
  taxRate: BasisPoints;
  net: Cents;
  deductionOf?: string | null;
}

interface Kostenstellenerloes extends Kostenstellen {
  net: Cents;
  rabattbasis: Cents;
}

function gruppiere(positionen: readonly InvoiceRevenuePosition[]) {
  const saetze = new Map<BasisPoints, Map<string, Kostenstellenerloes>>();
  for (const { taxRate, net, deductionOf, kost1, kost2 } of positionen) {
    let teile = saetze.get(taxRate);
    if (!teile) {
      teile = new Map();
      saetze.set(taxRate, teile);
    }
    const key = JSON.stringify([kost1 ?? null, kost2 ?? null]);
    let teil = teile.get(key);
    if (!teil) {
      teil = { net: 0, rabattbasis: 0, ...(kost1 ? { kost1 } : {}), ...(kost2 ? { kost2 } : {}) };
      teile.set(key, teil);
    }
    teil.net += net;
    if (!deductionOf) teil.rabattbasis += net;
  }
  return saetze;
}

/** Bei gleichgerichteten Grundlagen darf der Abzug keine Kostenstelle über ihren Betrag hinaus mindern. */
export function verteileErloesabzug(rabatt: Cents, grundlagen: Cents[]): Cents[] {
  const vorzeichen = Math.sign(rabatt);
  const summe = grundlagen.reduce((sum, basis) => sum + basis, 0);
  if (rabatt === 0 || grundlagen.some((basis) => basis * vorzeichen < 0) || Math.abs(summe) < Math.abs(rabatt)) {
    return distribute(rabatt, grundlagen);
  }
  const gesamt = BigInt(Math.abs(summe));
  const abzug = BigInt(Math.abs(rabatt));
  let laufendeBasis = 0n;
  let bisher = 0n;
  return grundlagen.map((basis) => {
    laufendeBasis += BigInt(Math.abs(basis));
    const bisHier = (2n * abzug * laufendeBasis + gesamt) / (2n * gesamt);
    const anteil = bisHier - bisher;
    bisher = bisHier;
    return anteil === 0n ? 0 : Number(anteil) * vorzeichen;
  });
}

/** Teilt nur das gebuchte Netto auf. Bemessungsgrundlage und Steuer des Satzes kommen aus den Belegsummen. */
export function invoiceRevenueShares(positionen: readonly InvoiceRevenuePosition[], steuern: readonly TaxBreakdown[]) {
  const saetze = gruppiere(positionen);
  const teile = steuern.map(({ rate, base }) => {
    const gruppen = [...(saetze.get(rate)?.values() ?? [])];
    saetze.delete(rate);
    const nettoVorRabatt = gruppen.reduce((sum, teil) => sum + teil.net, 0);
    const rabatte = verteileErloesabzug(
      nettoVorRabatt - base,
      gruppen.map((teil) => teil.rabattbasis),
    );
    const erloese = gruppen.flatMap(({ net, kost1, kost2 }, i) => {
      const betrag = net - rabatte[i]!;
      return betrag === 0 ? [] : [{ betrag, ...(kost1 ? { kost1 } : {}), ...(kost2 ? { kost2 } : {}) }];
    });
    if (erloese.reduce((sum, teil) => sum + teil.betrag, 0) !== base) {
      throw new RangeError("Die Rechnungspositionen passen nicht zur gebuchten Bemessungsgrundlage.");
    }
    return [rate, erloese] as const;
  });
  if (saetze.size) throw new RangeError("Die Rechnungspositionen enthalten einen Steuersatz ohne Belegsumme.");
  return new Map(teile);
}
