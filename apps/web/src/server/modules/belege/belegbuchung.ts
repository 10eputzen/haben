import {
  assetAccount,
  documentPosting,
  documentSplitPosting,
  einzigeKontierung,
  type ExpenseCategory,
  type Kontenrahmen,
  type PostingLine,
  type Rechtsform,
  buchungstagBeleg,
  steuerWartetAufAusfuehrung,
  istReverseChargeIn,
} from "@haben/core";
import { splitEntry } from "@haben/import";
import type { schema, Tx } from "../../db/index.ts";
import { UserError } from "../../errors.ts";
import { post } from "../buchhaltung/index.ts";
import { loadCostCenterCodes } from "../kostenstellen/index.ts";
import { belegKategorie, einzigePosition, ganzPrivat, istEntnahme, privatteil, sperreKostenstellen, type Belegposition } from "./positionen.ts";
import { splitBookingIssues, splitLines } from "./splits.ts";

/*
 * Buchungszeilen eines Belegs: beim Buchen und beim Storno (Gegenbuchung im heutigen Format, wenn es auf jedem Konto
 * dasselbe ergibt, docs/adr/journal-als-quelle.md). Die Beträge kommen je Satz vom Beleg, nicht nachgerechnet: die Steuer
 * steht auf der Rechnung.
 */

type Document = typeof schema.documents.$inferSelect;
type Amount = { taxRate: number; net: number; tax: number; vorsteuerAnteil?: number | null };
type Kostenstellen = Pick<PostingLine, "kost1" | "kost2">;

/** Den Beleg erst festschreiben, wenn seine Kostenstellen in den DATEV-Buchungssatz passen. */
export async function bucheBelegzeilen(tx: Tx, firma: Parameters<typeof post>[1], buchung: Parameters<typeof post>[2]): Promise<string> {
  if (buchung.lines.some((zeile) => zeile.kost1 || zeile.kost2)) {
    try {
      splitEntry({ ...buchung, voucher: "", locked: false }, firma.kontenrahmen);
    } catch (error) {
      throw new UserError(error instanceof Error ? error.message : "Die Aufteilung mit Kostenstellen lässt sich nicht nach DATEV exportieren.");
    }
  }
  return post(tx, firma, buchung);
}

/** Die Kennungen der gespeicherten betrieblichen Zuordnungen beim Buchen in die Journalzeilen übernehmen. */
export async function kostenstellenDerPositionen(tx: Tx, positionen: readonly Belegposition[]): Promise<ReadonlyMap<Belegposition, Kostenstellen>> {
  const betrieb = positionen.filter((p) => !istEntnahme(p) && (p.kost1Id != null || p.kost2Id != null));
  await sperreKostenstellen(tx, betrieb);
  const proPaar = new Map<string, Kostenstellen>();
  const jePosition = new Map<Belegposition, Kostenstellen>();
  for (const p of betrieb) {
    const paar = `${p.kost1Id ?? ""}|${p.kost2Id ?? ""}`;
    let codes = proPaar.get(paar);
    if (!codes) {
      const { kost1, kost2 } = await loadCostCenterCodes(tx, p, { allowArchived: true });
      codes = { ...(kost1 != null ? { kost1 } : {}), ...(kost2 != null ? { kost2 } : {}) };
      proPaar.set(paar, codes);
    }
    jePosition.set(p, codes);
  }
  return jePosition;
}

/** Bei § 13b zahlst du nur netto; die Steuer geht ans Finanzamt, nicht an den Lieferanten */
export function totalsOf(amounts: Amount[], reverseCharge: string | null = null) {
  const net = amounts.reduce((s, a) => s + a.net, 0);
  const tax = amounts.reduce((s, a) => s + a.tax, 0);
  return { net, tax, gross: reverseCharge ? net : net + tax };
}

export function belegSummen(doc: Pick<Document, "reverseCharge">, amounts: Amount[]) {
  return {
    ...totalsOf(amounts, doc.reverseCharge),
    taxes: [...amounts].sort((a, b) => b.taxRate - a.taxRate).map((a) => ({ rate: a.taxRate, base: a.net, tax: a.tax, vorsteuerAnteil: a.vorsteuerAnteil })),
  };
}

/**
 * Wunschtag der Buchung: der Tag, an dem die Steuer entsteht (buchungstagBeleg: § 13b nach der Leistung, #2137, Erwerb
 * mit der Rechnung, spätestens im Monat nach der Lieferung, #2139). Bar oder privat bezahlt bucht der Aufrufer die
 * Zahlung dann getrennt zum Belegdatum (belegzahlung.ts, #2147), damit Kassenbuch und EÜR (Abfluss, § 11 Abs. 2 EStG)
 * beim Tag der Zahlung bleiben. Eine Gutschrift berichtigt im Zeitraum der Änderung (§ 17 Abs. 1 UStG), also beim
 * Belegdatum. Lässt sich am Wunschtag nicht buchen (datumGesperrt), nimmt der Aufrufer das Belegdatum.
 */
export function belegBuchungstag(doc: Document): string {
  const belegdatum = doc.documentDate!;
  if (doc.gross < 0) return belegdatum;
  return buchungstagBeleg({
    belegdatum,
    leistungVon: doc.serviceFrom,
    leistungBis: doc.serviceTo,
    reverseCharge: doc.reverseCharge,
    teilleistungen13b: doc.teilleistungen13b,
  });
}

/**
 * Die Leistung ist beim Buchen noch nicht ausgeführt (#693): Die Vorsteuer kommt auf das Zwischenkonto und wird im Monat
 * der Ausführung frei, bei Zahlung vorher mit der Zahlung (umsatzsteuer/vorsteuer-freigabe.ts). Bei § 13b Abs. 1 mit
 * Leistung nach dem Belegmonat wartet ebenso die selbst geschuldete Steuer (#2181), mit Teilleistungen je Monat unabhängig
 * vom Belegdatum (#2182). Nur über die Bank: bar und privat ist
 * der Beleg mit der Buchung bezahlt, also vorher gezahlt, da gäbe es kein Ereignis, das sie nachzieht. Welche Belege
 * überhaupt warten, sagt steuerWartetAufAusfuehrung.
 */
export function leistungNochNichtAusgefuehrt(doc: Document, positionen: readonly Belegposition[]): boolean {
  return (
    doc.payment === "bank" &&
    steuerWartetAufAusfuehrung({
      belegdatum: doc.documentDate,
      leistungVon: doc.serviceFrom,
      leistungBis: doc.serviceTo,
      reverseCharge: doc.reverseCharge,
      category: belegKategorie(positionen),
      gross: doc.gross,
      erstattetBezahltes: doc.erstattetBezahltes,
      teilleistungen13b: doc.teilleistungen13b,
    }) !== null
  );
}

/**
 * Die Zeilen der Belegbuchung aus den Positionen (#1975); `vorsteuerAbzug` wie am Beleg festgehalten (Kleinunternehmer
 * ziehen keine Vorsteuer ab). Eine betriebliche Kontierung neben Entnahmen bucht wie ein Beleg mit einer Kategorie
 * (documentPosting), auch für Anlagen, Einfuhrumsatzsteuer und Erwerb, ebenso nur Entnahmen (ganzPrivat); mehrere wie eine
 * Aufteilung (documentSplitPosting).
 */
export function belegZeilen(
  doc: Document,
  amounts: Amount[],
  positionen: readonly Belegposition[],
  books: { kontenrahmen: Kontenrahmen; rechtsform: Rechtsform },
  vorsteuerAbzug: boolean | number,
  /** Eigene Sachkonten (#270): ID → Nummer; eine Position mit eigenem Konto bucht dort statt auf das Konto der Kategorie */
  eigene: ReadonlyMap<string, string> = new Map(),
  kostenstellen: ReadonlyMap<Belegposition, Kostenstellen> = new Map(),
): PostingLine[] {
  const totals = belegSummen(doc, amounts);
  const eine = einzigePosition(positionen);
  const eineMitKostenstellen = einzigeKontierung(positionen, (p) => {
    const { kost1, kost2 } = kostenstellen.get(p) ?? {};
    return JSON.stringify([p.category, p.ownAccountId, kost1, kost2]);
  });
  const spaeter = leistungNochNichtAusgefuehrt(doc, positionen);
  if (!eineMitKostenstellen && !ganzPrivat(positionen)) {
    // Bei gleichem Sachkonto lösen unterschiedliche Kostenstellen erstmals die vorhandene Aufteilung aus.
    if (eine) {
      const [issue] = splitBookingIssues(doc, amounts, positionen, books.rechtsform);
      if (issue) throw new UserError(issue);
    }
    return documentSplitPosting(
      totals,
      splitLines(positionen, eigene).map((line, i) => ({ ...line, ...kostenstellen.get(positionen[i]!) })),
      books.kontenrahmen,
      books.rechtsform,
      doc.payment,
      vorsteuerAbzug,
      // ig_erwerb lehnt splitBookingIssues mit Aufteilung ab; § 13b (#508) bucht je Zeile mit RC13bEU, RC13bDrittland bzw. RC13bInland
      istReverseChargeIn(doc.reverseCharge) ? doc.reverseCharge : null,
      // Gutschrift, die bereits Bezahltes erstattet: Vorsteuerminderung erst mit dem Ausgleich (#786)
      doc.erstattetBezahltes,
      // Leistung beim Buchen noch nicht ausgeführt: Vorsteuer, bei § 13b auch die Steuer, auf die Parkkonten bis zur
      // Freigabe oder Zahlung (#693, #2181)
      spaeter,
      eine !== null,
    );
  }
  // Anlage: auf das Anlagekonto statt in den Aufwand; ohne Vorsteuerabzug gehört die Steuer zu den Anschaffungskosten
  const asset = eineMitKostenstellen?.category === "anlage" ? doc.asset : null;
  const eigenesKonto = eineMitKostenstellen?.ownAccountId ? eigene.get(eineMitKostenstellen.ownAccountId) : undefined;
  return documentPosting(
    totals,
    // Ganz privat bucht nichts in den Aufwand; „sonstiges“ nur, weil documentPosting eine Kategorie braucht
    (eineMitKostenstellen?.category ?? "sonstiges") as ExpenseCategory,
    books.kontenrahmen,
    books.rechtsform,
    doc.payment,
    vorsteuerAbzug,
    asset ? assetAccount(asset.kind, asset.method, books.kontenrahmen) : eigenesKonto,
    privatteil(doc, positionen),
    doc.reverseCharge,
    doc.erstattetBezahltes,
    spaeter,
    eineMitKostenstellen ? kostenstellen.get(eineMitKostenstellen) : undefined,
  );
}
