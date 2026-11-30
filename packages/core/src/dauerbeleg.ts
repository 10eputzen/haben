/**
 * Dauerbelege: wiederkehrende Ausgaben (Miete, Versicherung, Leasing, Abos) einmal als Vorlage erfasst; Haben legt daraus
 * im Intervall Eingangsbelege an. Termine wie bei wiederkehrenden Rechnungen (recurring.ts): Ankertag, der 31. wird in
 * kürzeren Monaten zum Monatsende und springt danach zurück, verpasste Termine werden nachgeholt.
 */
import { positionenAusSaetzen } from "./beleg-positionen.ts";
import { EXPENSE_CATEGORIES, hatEigenschaft, PRIVATENTNAHME, type ExpenseCategory } from "./kontenplan.ts";
import { taxIncluded, type BasisPoints, type Cents, type Prozent } from "./money.ts";
import { type Recurrence, recurrenceParts } from "./recurrence.ts";
import { recurrenceDueDates, nextRecurrenceDate } from "./recurring.ts";

/** aktiv = legt Belege an, pausiert = vorübergehend nicht, beendet = endgültig (Enddatum erreicht oder von Hand) */
export const DAUERBELEG_STATUS = {
  aktiv: "aktiv",
  pausiert: "pausiert",
  beendet: "beendet",
} as const;

export type DauerbelegStatus = keyof typeof DAUERBELEG_STATUS;

export const DAUERBELEG_STATUS_KEYS = Object.keys(DAUERBELEG_STATUS) as [DauerbelegStatus, ...DauerbelegStatus[]];

export interface DauerbelegTermine {
  nextDate: string;
  /** Dauer nach ISO 8601 wie bei wiederkehrenden Rechnungen (recurrence.ts, #1691) */
  recurrence: Recurrence;
  anchorDay: number;
  endDate: string | null;
}

/**
 * Eine Zeile der Vorlage (#1975). Trägt sie ihre Kategorie selbst, ist sie eine Position des erzeugten Belegs. Fehlt
 * die Kategorie, gilt die Kategorie der Vorlage und ein Privatanteil in Prozent (`privateShare`) daneben: so liegen
 * Vorlagen aus der Zeit vor den Positionen.
 */
export interface DauerbelegBetrag {
  taxRate: BasisPoints;
  net: Cents;
  tax: Cents;
  /** Kategorie der Position; fehlt bei Zeilen ohne eigene Kategorie (Altbestand) */
  category?: ExpenseCategory | null;
  /** Freie Beschreibung der Position, wie am Beleg (#1975) */
  description?: string;
}

/** Eine Position der Vorlage, wie der erzeugte Beleg sie als Zeile bekommt (#1975) */
export interface DauerbelegPosition {
  category: ExpenseCategory | null;
  description: string;
  taxRate: BasisPoints;
  net: Cents;
  tax: Cents;
  /** Nur am Privatanteil einer Vorlage ohne eigene Positionen: Platz (ab 1) seiner Position (positionenAusSaetzen) */
  parentId?: number | null;
}

/**
 * Die Positionen einer Vorlage (#1975). Trägt jede Zeile ihre Kategorie, sind es genau diese Positionen, samt
 * Entnahmezeile. Zeilen ohne eigene Kategorie stammen aus der Zeit davor: Dann gilt die Kategorie der Vorlage und ihr
 * Privatanteil wird je Satz zu einer Position `privatentnahme`, gerundet wie bisher gebucht (positionenAusSaetzen).
 * Nur dieser Altbestand liest den Prozentsatz der Vorlage noch.
 */
export function dauerbelegPositionen(vorlage: { category: string; privateShare: Prozent; amounts: DauerbelegBetrag[] }): DauerbelegPosition[] {
  if (vorlage.amounts.every((a) => a.category == null)) {
    const saetze = [...vorlage.amounts].sort((a, b) => b.taxRate - a.taxRate);
    const kategorie = Object.hasOwn(EXPENSE_CATEGORIES, vorlage.category) ? (vorlage.category as ExpenseCategory) : null;
    return positionenAusSaetzen(kategorie, vorlage.privateShare, saetze).map(({ category, taxRate, net, tax, parentId }) => ({
      category,
      description: "",
      taxRate,
      net,
      tax,
      ...(parentId ? { parentId } : {}),
    }));
  }
  return vorlage.amounts.map((a) => ({
    category: a.category == null ? (vorlage.category as ExpenseCategory) : a.category,
    description: a.description ?? "",
    taxRate: a.taxRate,
    net: a.net,
    tax: a.tax,
  }));
}

/**
 * Periode eines Termins: bei Monaten der Monatserste. Je Vorlage und Periode entsteht höchstens ein Beleg (eindeutiger
 * Index), auch wenn der nächste Termin von Hand auf einen anderen Tag im selben Monat verschoben wird. Bei Wochen liegen
 * mehrere Termine in einem Monat; dort ist die Periode der Termin selbst.
 */
export function dauerbelegPeriode(termin: string, recurrence: Recurrence): string {
  return recurrenceParts(recurrence).weeks === null ? `${termin.slice(0, 7)}-01` : termin;
}

/** Alle fälligen Termine bis einschließlich heute, höchstens bis zum Enddatum; verpasste werden nachgeholt */
export function faelligeTermine(vorlage: DauerbelegTermine, heute: string): string[] {
  return recurrenceDueDates(vorlage.nextDate, vorlage.recurrence, vorlage.anchorDay, heute, vorlage.endDate);
}

/** Termin nach dem angegebenen: Monate am Ankertag, Wochen plus 7, 14 oder 28 Tage */
export function folgeTermin(termin: string, vorlage: Pick<DauerbelegTermine, "recurrence" | "anchorDay">): string {
  return nextRecurrenceDate(termin, vorlage.recurrence, vorlage.anchorDay);
}

/** Die nächsten Termine für die Vorschau, höchstens bis zum Enddatum */
export function vorschauTermine(vorlage: DauerbelegTermine, anzahl: number): string[] {
  const termine: string[] = [];
  let termin = vorlage.nextDate;
  while (termine.length < anzahl && (!vorlage.endDate || termin <= vorlage.endDate)) {
    termine.push(termin);
    termin = folgeTermin(termin, vorlage);
  }
  return termine;
}

/**
 * Erster Termin am oder nach dem Stichtag. Beim Fortsetzen nach einer Pause: Termine, die in die Pause fielen, legt
 * Haben nicht an (etwa mietfreie Monate); wer sie doch will, setzt den nächsten Termin zurück.
 */
export function terminAbStichtag(vorlage: Pick<DauerbelegTermine, "nextDate" | "recurrence" | "anchorDay">, stichtag: string): string {
  let termin = vorlage.nextDate;
  for (let i = 0; termin < stichtag && i < 1200; i++) termin = folgeTermin(termin, vorlage);
  return termin;
}

/** Fällig am: Termin plus Zahlungsziel in Tagen (0 = am Termin) */
export function dauerbelegFaellig(termin: string, tage: number): string {
  const date = new Date(`${termin}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + tage);
  return date.toISOString().slice(0, 10);
}

/** Was gegen die Vorlage spricht; leere Liste = in Ordnung */
export function dauerbelegProbleme(vorlage: {
  nextDate: string;
  endDate: string | null;
  category: string;
  amounts: DauerbelegBetrag[];
  /** Das hinterlegte Dokument weist die Umsatzsteuer gesondert aus (Dauerrechnung, Vertrag mit Steuerbetrag) */
  taxShown: boolean;
  /** Das Dokument nennt nur Endbetrag und Steuersatz, höchstens 250 € je Termin: Kleinbetragsrechnung (#1101) */
  kleinbetrag: boolean;
}): string[] {
  const probleme: string[] = [];
  if (vorlage.endDate && vorlage.endDate < vorlage.nextDate) probleme.push("Das Ende liegt vor dem nächsten Termin.");
  // Welche Kategorie kein Dauerbeleg sein kann, sagt der Steckbrief (kontenplan.ts); heute nur das Anlagegut
  if (Object.hasOwn(EXPENSE_CATEGORIES, vorlage.category) && !hatEigenschaft(vorlage.category, "dauerbeleg")) {
    probleme.push(
      vorlage.category === "anlage"
        ? "Anlagegüter werden nicht als Dauerbeleg erfasst, sondern einzeln mit Abschreibung."
        : "Diese Kategorie lässt sich nicht als Dauerbeleg erfassen.",
    );
  }
  if (vorlage.amounts.length === 0 || vorlage.amounts.every((a) => a.net === 0 && a.tax === 0)) probleme.push("Beträge fehlen.");
  if (vorlage.amounts.some((a) => a.net < 0 || a.tax < 0)) probleme.push("Dauerbelege sind Ausgaben; Gutschriften erfasst du als einzelnen Beleg.");
  // Ein Satz steht je Kategorie einmal: neben der betrieblichen Zeile darf eine Entnahmezeile denselben Satz tragen (#1975)
  const jeKategorie = vorlage.amounts.map((a) => `${a.category ?? "vorlage"}|${a.taxRate}`);
  if (new Set(jeKategorie).size !== jeKategorie.length) probleme.push("Jeder Steuersatz nur einmal je Kategorie.");
  // Eine Zeile mit eigener Kategorie ist eine Position; sie muss als Dauerbeleg zulässig sein
  if (
    vorlage.amounts.some(
      (a) =>
        a.category !== undefined &&
        a.category !== null &&
        a.category !== PRIVATENTNAHME &&
        (!Object.hasOwn(EXPENSE_CATEGORIES, a.category) || !hatEigenschaft(a.category, "dauerbeleg")),
    )
  )
    probleme.push("Eine Position der Vorlage hat eine Kategorie, die es als Dauerbeleg nicht gibt.");
  if (vorlage.amounts.some((a) => a.category === PRIVATENTNAHME) && !vorlage.amounts.some((a) => a.category !== undefined && a.category !== PRIVATENTNAHME))
    probleme.push("Eine Entnahmezeile braucht mindestens eine betriebliche Position.");
  if (vorlage.kleinbetrag) {
    probleme.push(...kleinbetragProbleme(vorlage));
    return probleme;
  }
  // § 15 Abs. 1 Nr. 1 UStG: Vorsteuer nur aus einer Rechnung mit gesondert ausgewiesener Steuer (§ 14 Abs. 4 Nr. 8 UStG);
  // ein Vertrag gilt als Rechnung, wenn er die Angaben enthält (UStAE 14.1 Abs. 2)
  if (!vorlage.taxShown && vorlage.amounts.some((a) => a.tax !== 0)) probleme.push(VORSTEUER_HINWEIS);
  return probleme;
}

/** Höchstbetrag einer Kleinbetragsrechnung, brutto (§ 33 UStDV) */
export const KLEINBETRAG_GRENZE: Cents = 25_000;

export const KLEINBETRAG_HINWEIS =
  "Eine Kleinbetragsrechnung geht nur bis 250 € brutto je Termin (§ 33 UStDV). Darüber braucht es ein Dokument, das die Umsatzsteuer gesondert ausweist.";

export const KLEINBETRAG_AUFTEILUNG = "Bei einer Kleinbetragsrechnung teilt Haben den Endbetrag je Satz in Netto und Steuer auf (§ 35 Abs. 1 UStDV).";

/**
 * Kleinbetragsrechnung am Dauerbeleg (#1101): Der Vertrag nennt nur Endbetrag und Steuersatz. Mit den Zahlungsbelegen ist
 * er die Rechnung über die einzelne Teilleistung (§ 31 Abs. 1 UStDV, UStAE 14.5 Abs. 17); deren Gesamtbetrag ist der Betrag
 * je Termin und darf 250 € nicht übersteigen (§ 33 UStDV, UStAE 14.6 Abs. 1). Die Vorsteuer ist die Aufteilung des
 * Endbetrags (§ 35 Abs. 1 UStDV), kaufmännisch gerundet wie am Beleg (`taxIncluded`).
 */
function kleinbetragProbleme(vorlage: { taxShown: boolean; amounts: DauerbelegBetrag[] }): string[] {
  if (vorlage.taxShown) return ["Entweder weist das Dokument die Steuer aus, oder es ist eine Kleinbetragsrechnung."];
  const probleme: string[] = [];
  if (vorlage.amounts.some((a) => a.tax !== taxIncluded(a.net + a.tax, a.taxRate))) probleme.push(KLEINBETRAG_AUFTEILUNG);
  if (dauerbelegSummen(vorlage.amounts).gross > KLEINBETRAG_GRENZE) probleme.push(KLEINBETRAG_HINWEIS);
  return probleme;
}

/** Hinweis, wenn das Dokument keine Umsatzsteuer ausweist */
export const VORSTEUER_HINWEIS =
  "Vorsteuer nur mit einem Dokument, das die Umsatzsteuer gesondert ausweist (Dauerrechnung oder Vertrag mit Steuerbetrag) oder als Kleinbetragsrechnung bis 250 € je Termin Endbetrag und Steuersatz nennt. Sonst den Betrag mit 0 % erfassen.";

/** Summen der Beträge: Netto, Steuer, Brutto */
export function dauerbelegSummen(amounts: DauerbelegBetrag[]): { net: Cents; tax: Cents; gross: Cents } {
  const net = amounts.reduce((s, a) => s + a.net, 0);
  const tax = amounts.reduce((s, a) => s + a.tax, 0);
  return { net, tax, gross: net + tax };
}
