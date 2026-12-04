import { istEingabeziel, type Taste } from "./tastatur.ts";

/**
 * Alle Tastenkürzel an einer Stelle (#2453): Die Übersicht („?“ oder „Tastenkürzel anzeigen“ in der Suche) zeigt diese
 * Liste, Knöpfe nehmen `title` und `aria-keyshortcuts` aus denselben Konstanten, und ein Test gleicht sie mit der Tabelle in
 * `docs/barrierefreiheit.md` ab. Wer ein Kürzel hinzufügt, trägt es hier ein (DESIGN.md, Tastenkürzel).
 */

/** Öffnet die Schnellsuche von jeder Seite; angezeigt in der Navigation */
export const PALETTE_KUERZEL: readonly Taste[] = ["mod", "K"];
export const PALETTE_ALT_KUERZEL: readonly Taste[] = ["/"];
/** Seitenleiste ein- und ausklappen, wie in VS Code; B liegt auf ISO-DE ohne Umschalt */
export const EINKLAPP_KUERZEL: readonly Taste[] = ["mod", "B"];
/** Bucht den Beleg, auch aus einem Eingabefeld */
export const BUCHEN_KUERZEL: readonly Taste[] = ["mod", "Enter"];
/**
 * Öffnet die Übersicht. Wie `/` für die Suche zählt das Zeichen, nicht die Taste: auf ISO-DE Umschalt+ß, auf US Umschalt+/.
 * Die Ausnahme von der Regel „ohne Umschalt“ ist in DESIGN.md festgehalten; `?` ist die übliche Taste für die Hilfe.
 */
export const UEBERSICHT_KUERZEL: readonly Taste[] = ["?"];

/** Auszeichnung in Textfeldern mit den Knöpfen F, K, U (FormattedTextarea); dort ist Strg+B fett, nicht die Seitenleiste */
export const FETT_KUERZEL: readonly Taste[] = ["mod", "B"];
export const KURSIV_KUERZEL: readonly Taste[] = ["mod", "I"];
export const UNTERSTRICHEN_KUERZEL: readonly Taste[] = ["mod", "U"];

/** Kürzel, die neben fett, kursiv und unterstrichen auch im Eingabefeld wirken; alle übrigen tippen dort wie sonst */
export const IM_FELD: readonly (readonly Taste[])[] = [PALETTE_KUERZEL, BUCHEN_KUERZEL];

export interface Tastenkuerzel {
  /** Eine oder mehrere gleichwertige Varianten, etwa `J` und `→` */
  tasten: readonly (readonly Taste[])[];
  text: string;
}

export interface KuerzelGruppe {
  titel: string;
  kuerzel: readonly Tastenkuerzel[];
}

/** Gruppe mit eigener Zeile in der Tabelle „Seite | Kürzel“ in docs/barrierefreiheit.md; `doku` ist ihre erste Spalte */
export interface DokuGruppe extends KuerzelGruppe {
  doku: string;
}

/** Kürzel einer Seite: `seite` prüft den Pfad */
export interface SeitenKuerzel extends DokuGruppe {
  seite: (pfad: string) => boolean;
}

export const ALLGEMEINE_KUERZEL: KuerzelGruppe = {
  titel: "Allgemein",
  kuerzel: [
    { tasten: [PALETTE_KUERZEL, PALETTE_ALT_KUERZEL], text: "Suche öffnen" },
    { tasten: [EINKLAPP_KUERZEL], text: "Seitenleiste ein- und ausklappen (am Desktop)" },
    { tasten: [UEBERSICHT_KUERZEL], text: "Tastenkürzel anzeigen" },
  ],
};

export const SEITEN_KUERZEL: readonly SeitenKuerzel[] = [
  {
    titel: "Bankabgleich",
    doku: "[Bankabgleich]",
    seite: (pfad) => pfad === "/bank",
    kuerzel: [
      { tasten: [["Enter"]], text: "Umsatz zuordnen" },
      { tasten: [["J"]], text: "nächster Umsatz" },
      { tasten: [["K"]], text: "voriger Umsatz" },
      { tasten: [["Leertaste"]], text: "Umsatz mit bestätigbarem Vorschlag zum gemeinsamen Bestätigen markieren" },
    ],
  },
  {
    titel: "Beleg prüfen",
    doku: "[Beleg prüfen]",
    seite: (pfad) => /^\/belege\/[^/]+$/.test(pfad),
    kuerzel: [
      { tasten: [["J"], ["→"]], text: "nächster Beleg" },
      { tasten: [["K"], ["←"]], text: "voriger Beleg" },
      { tasten: [BUCHEN_KUERZEL], text: "Beleg buchen" },
      { tasten: [["Esc"]], text: "zurück zur Liste" },
    ],
  },
];

/** Textfelder mit Auszeichnung gibt es auf vielen Seiten (Belegtexte, Artikel, Textbausteine, Fußzeile); sie stehen immer da */
export const TEXTFELD_KUERZEL: DokuGruppe = {
  titel: "In Textfeldern mit F, K, U",
  doku: "[Belegtexte]",
  kuerzel: [
    { tasten: [FETT_KUERZEL], text: "fett" },
    { tasten: [KURSIV_KUERZEL], text: "kursiv" },
    { tasten: [UNTERSTRICHEN_KUERZEL], text: "unterstrichen" },
  ],
};

/** Was die Übersicht auf einer Seite zeigt: erst die Kürzel der Seite, dann die allgemeinen, zuletzt die der Textfelder */
export function kuerzelFuer(pfad: string): KuerzelGruppe[] {
  return [...SEITEN_KUERZEL.filter((gruppe) => gruppe.seite(pfad)), ALLGEMEINE_KUERZEL, TEXTFELD_KUERZEL];
}

/** Ob ein Tastendruck die Übersicht öffnet: das Zeichen `?` ohne Strg, ⌘ oder Alt (AltGr meldet Strg+Alt), nicht im Feld */
export function istUebersichtTaste(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "target">): boolean {
  return event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey && !istEingabeziel(event.target);
}
