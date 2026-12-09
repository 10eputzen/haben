import type { Cents } from "@haben/core";
import type { Kontenrahmen } from "../datev.ts";
import type { LegacyVoucher } from "../lexoffice/map.ts";
import type { Pflege } from "../plugin-pflege.ts";

/*
 * Vertrag zwischen dem Umzug in Haben und einem Programm, aus dem jemand umzieht (#2824), nach dem Muster von `PspAdapter`.
 * Das Plugin liest die Quelle und setzt sie in getypte Objekte um, ohne Datenbank; Speichern im Archiv, offene Posten am
 * Stichtag und den Abgleich je Jahr macht der Umzug (apps/web, modules/archiv), gleich für jedes Plugin. Ein Plugin liegt in
 * `packages/import/src/umzug/<id>/plugin.ts` mit einer README daneben; die App findet es dort ohne Eintrag in einer Liste.
 *
 * Offene Posten stecken in `zahlung` des Belegs (offener Betrag, Zahlungen); Buchungen kommen bei allen Programmen als
 * DATEV-Stapel oder Export in „Exporte ablegen“ und brauchen hier keinen eigenen Teil.
 */

/** Was das Plugin vom Nutzer liest: heute eine Datei; ein Zugang über die API (Lexware, sevDesk …) kommt mit dem ersten Umzug, der ihn braucht */
export type UmzugsQuelle = { art: "datei"; bytes: Uint8Array; dateiname: string };

/** Was der Umzug über die Firma weiß und das Plugin zum Umsetzen braucht */
export interface UmzugsKontext {
  kontenrahmen: Kontenrahmen;
}

/** Zahlungsstand eines Belegs wie in `lexoffice_vouchers.payment`; daraus bildet der Umzug die offenen Posten */
export interface UmzugsZahlung {
  status: "paid" | "open" | "partially_paid";
  openAmount: Cents;
  paidDate: string | null;
  items: { type: "payment"; date: string; amount: Cents }[];
}

/** Ein Beleg aus der Quelle: Kopf mit Beträgen, Zahlungsstand und die Rohdaten zum Nachweis */
export interface UmzugsBeleg {
  beleg: LegacyVoucher;
  zahlung: UmzugsZahlung | null;
  roh: Record<string, unknown>;
}

export interface UmzugsErgebnis<Vorschau = unknown> {
  belege: UmzugsBeleg[];
  /** Geschäftsjahre der Quelle; das erste bekommt die Originaldatei im Archiv */
  jahre: number[];
  /** Notiz zur Originaldatei im Archiv, etwa „WISO-Originalexport (Buchungen CSV)“ */
  originalNotiz: string;
  /** Was der Testlauf vor der Übernahme zeigt; eigen je Plugin */
  vorschau: Vorschau;
}

/** Fehler in der Quelle, den der Nutzer beheben kann (falsche Datei, fehlende Spalte); der Umzug zeigt die Meldung so an */
export class UmzugsLesefehler extends Error {
  override name = "UmzugsLesefehler";
}

export interface UmzugsPlugin<Vorschau = unknown> {
  /** Kennung: Name des Ordners und `source` im Archiv (lexoffice_vouchers, lexoffice_imports) */
  id: string;
  /** Name für Meldungen und Oberfläche */
  name: string;
  pflege: Pflege;
  /** Was der Nutzer mitbringt, für die Oberfläche */
  braucht: { art: "datei"; beschreibung: string };
  /** Liest die Quelle und setzt sie um; wirft `UmzugsLesefehler`, wenn die Quelle nicht passt */
  lies(quelle: UmzugsQuelle, ctx: UmzugsKontext): UmzugsErgebnis<Vorschau> | Promise<UmzugsErgebnis<Vorschau>>;
}
