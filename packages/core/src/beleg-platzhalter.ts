/*
 * Platzhalter in Einleitung und Hinweis von Rechnung und Angebot (#1334), auch aus Textbausteinen; aufgelöst werden sie
 * in Vorschau und beim Festschreiben (apps/web, rechnungen/beleg-platzhalter.ts). Die Namen sind die der E-Mail-Vorlagen.
 */

/** Platzhalter mit Beschreibung für die Oberfläche, in der Reihenfolge der Anzeige */
export const BELEG_PLATZHALTER = {
  art: "Art des Belegs (Rechnung, Schlussrechnung …, Angebot)",
  nummer: "Nummer, in der Vorschau eines Entwurfs die voraussichtliche",
  datum: "Rechnungs- bzw. Angebotsdatum",
  betrag: "Gesamtbetrag brutto wie in der E-Mail (Schlussrechnung: nach Abzug der Abschläge)",
  faellig: "Fälligkeit (nur Rechnung)",
  gueltig: "gültig bis (nur Angebot)",
  leistungszeitraum: "Leistungszeitraum bzw. Leistungsdatum, leer ohne Angabe",
  kunde: "Name des Kunden",
  firma: "dein Firmenname",
  // Das Zahlungskonto des Belegs (#1888), ohne Auswahl der Standard aus den Firmendaten (rechnungen/beleg-platzhalter.ts, doc.seller)
  iban: "IBAN des gewählten Zahlungskontos, sonst aus den Firmendaten, in Vierergruppen",
  bic: "BIC des gewählten Zahlungskontos, sonst aus den Firmendaten",
} as const;

/**
 * Satz unter der Summe (#1211): Zahlungssatz der Rechnung und Schlusssatz des Angebots, mit denselben Platzhaltern. Ein
 * eigener steht in den Firmendaten; leer gilt diese Vorgabe, auf Belegen in Englisch immer der Satz aus i18n.ts.
 */
export const SATZ_VORGABE = {
  rechnung: "Bitte überweisen Sie den Betrag bis zum {faellig} unter Angabe der Rechnungsnummer.",
  angebot: "Dieses Angebot gilt bis zum {gueltig}. Wir freuen uns auf Ihren Auftrag.",
} as const;

/** Längster eigener Satz; er steht als ein Absatz ohne Seitenumbruch unter der Summe, auf Rechnungen mit GiroCode daneben (layout-basis.typ) */
export const MAX_SATZ = 300;

/** Was gespeichert wird: in einer Zeile ohne doppelte Leerzeichen, die Vorgabe selbst als leer, damit eine spätere ankommt */
export function eigenerSatz(text: string, art: keyof typeof SATZ_VORGABE): string {
  const satz = text.replace(/\s+/g, " ").trim();
  return satz === SATZ_VORGABE[art] ? "" : satz;
}
