import type { Cents } from "./money.ts";

/**
 * Leistungsdatum eines Belegs (#693, #694, #622).
 *
 * „Ausgeführt am“ ist der letzte Tag des Leistungszeitraums. Steht nur der Anfang („Leistung von“), gilt dieser Tag;
 * ohne Angabe das Beleg- bzw. Rechnungsdatum. Eine Stelle für alle, die das Datum brauchen: Vorsteuerzuordnung am Beleg,
 * Umsatzsteuer der Ausgangsrechnung im Monat der Leistung und der Umrechnungskurs (bei Belegen siehe kursdatumBeleg).
 *
 * Bestehende Belege haben kein Leistungsdatum; sie zählen damit unverändert nach Belegdatum.
 */
export interface Leistungsangabe {
  /** Beleg- bzw. Rechnungsdatum (YYYY-MM-DD) */
  belegdatum: string;
  /** Erster Tag des Leistungszeitraums, optional */
  leistungVon?: string | null;
  /** Letzter Tag des Leistungszeitraums, optional */
  leistungBis?: string | null;
}

/** Tag, an dem die Leistung ausgeführt wurde; Grundlage der Vorsteuer- und Umsatzsteuerzuordnung */
export function leistungsdatum({ belegdatum, leistungVon, leistungBis }: Leistungsangabe): string {
  return leistungBis ?? leistungVon ?? belegdatum;
}

/**
 * Beim Buchen ist die Leistung noch nicht ausgeführt: Das Leistungsdatum liegt nach dem Belegdatum. Die Vorsteuer ist
 * dann noch nicht abziehbar (§ 15 Abs. 1 Satz 1 Nr. 1 UStG, beide Voraussetzungen müssen erfüllt sein), außer für einen
 * vorher gezahlten Anteil (UStAE 15.3 Abs. 1 Satz 2). Der Vergleich läuft über die Schreibweise, nicht über Zahlen.
 */
export function leistungNichtAusgefuehrt(angabe: Leistungsangabe): boolean {
  return leistungsdatum(angabe).localeCompare(angabe.belegdatum) > 0;
}

/**
 * Datum, nach dessen Monat ein Eingangsbeleg in Fremdwährung umgerechnet wird (§ 16 Abs. 6 Satz 1 UStG, #2093): der Tag
 * der Leistung, wenn sie am oder vor dem Belegdatum ausgeführt war. Liegt sie danach (Vorauszahlung, Jahresabo), nennt
 * das Gesetz den Monat der Zahlung; den kennt Haben beim Buchen nicht, meist ist es der Belegmonat, also das Belegdatum.
 * Beim innergemeinschaftlichen Erwerb der Monat, in dem die Erwerbsteuer entsteht (buchungstagBeleg, #2139): Das Gesetz
 * nennt für den Erwerb keine Leistung; der Kurs zum Zeitpunkt des Steueranspruchs (Art. 91 Abs. 2 MwStSystRL, wie
 * UStAE 18a.3 Abs. 3 Satz 2 bei der Lieferung) hält Kurs und Voranmeldung im selben Monat. Bucht Haben den Beleg doch
 * zum Belegdatum (bar oder privat bezahlt, Tag nicht buchbar, belegBuchungstag), bleibt der Kurs der Entstehung: Er folgt
 * dem Gesetz, nicht dem Buchungstag. Ausgangsrechnungen nehmen immer das Leistungsdatum (#694).
 */
export function kursdatumBeleg(angabe: Leistungsangabe & { reverseCharge?: string | null }): string {
  if (angabe.reverseCharge === "ig_erwerb") return buchungstagBeleg(angabe);
  if (leistungNichtAusgefuehrt(angabe)) return angabe.belegdatum;
  return leistungsdatum(angabe);
}

/** Letzter Tag des Monats, der `monate` nach dem Monat von `datum` liegt (JJJJ-MM-TT) */
function monatsende(datum: string, monate = 0): string {
  const ende = new Date(Date.UTC(Number(datum.slice(0, 4)), Number(datum.slice(5, 7)) + monate, 0));
  return ende.toISOString().slice(0, 10);
}

/**
 * Buchungstag eines Eingangsbelegs: der Tag, an dem seine Steuer entsteht. Meist das Belegdatum; bei § 13b als
 * Leistungsempfänger (#2137) für eine sonstige Leistung aus dem übrigen Gemeinschaftsgebiet der Ablauf des Monats der
 * Leistung (§ 13b Abs. 1 UStG), aus dem Drittland die Rechnung, spätestens der Ablauf des Monats nach der Leistung (§ 13b
 * Abs. 2 Nr. 1, UStAE 13b.12 Abs. 1); beim innergemeinschaftlichen Erwerb ebenso die Rechnung, spätestens der Ablauf des
 * Monats nach der Lieferung (§ 13 Abs. 1 Nr. 6 UStG, #2139). Ohne Leistungszeitraum oder mit einer Leistung nach dem
 * Belegdatum (Anzahlung, § 13b Abs. 4 Satz 2: Monat der Zahlung, den Haben beim Buchen nicht kennt) bleibt es beim
 * Belegdatum. Liegt der Tag im Monat des Belegdatums, gilt das Belegdatum; vordatiert wird nie.
 */
export function buchungstagBeleg(angabe: Leistungsangabe & { reverseCharge?: string | null }): string {
  const { belegdatum, reverseCharge } = angabe;
  // Nur wer die Steuer selbst schuldet (eu, drittland, ig_erwerb), hat einen eigenen Zeitpunkt
  if (!reverseCharge || leistungNichtAusgefuehrt(angabe)) return belegdatum;
  const spaetestens = monatsende(leistungsdatum(angabe), reverseCharge === "eu" ? 0 : 1);
  // Datumsangaben JJJJ-MM-TT: der Vergleich der Schreibweise ordnet sie; Math.min geht für Text nicht
  return spaetestens.localeCompare(belegdatum) < 0 ? spaetestens : belegdatum;
}

/** Was am Beleg darüber entscheidet, ob seine Vorsteuer bis zur Ausführung wartet */
export interface WarteAngabe {
  belegdatum: string | null;
  leistungVon?: string | null;
  leistungBis?: string | null;
  reverseCharge: string | null;
  category: string | null;
  gross: Cents;
  erstattetBezahltes: boolean;
}

/**
 * Wartet die Vorsteuer dieses Eingangsbelegs bis zur Ausführung der Leistung (§ 15 Abs. 1 Satz 1 Nr. 1 UStG)? Nur bei
 * einem Leistungsdatum nach dem Belegdatum. § 13b, innergemeinschaftlicher Erwerb und Einfuhrumsatzsteuer haben ihren
 * eigenen Zeitpunkt; eine Gutschrift berichtigt nach § 17 Abs. 1 UStG im Zeitraum der Änderung, also nach Belegdatum
 * bzw. mit dem Ausgleich („erstattet bereits Bezahltes“). Die Zahlungsart prüft der Aufrufer.
 */
export function vorsteuerWartetAufAusfuehrung(b: WarteAngabe): boolean {
  if (!b.belegdatum) return false;
  if (b.reverseCharge || b.category === "einfuhrumsatzsteuer") return false;
  if (b.erstattetBezahltes || b.gross < 0) return false;
  return leistungNichtAusgefuehrt({ belegdatum: b.belegdatum, leistungVon: b.leistungVon, leistungBis: b.leistungBis });
}
