import type { KapgSteuern } from "@haben/core";
import { Link } from "@tanstack/react-router";
import { formatDate } from "../../lib/format.ts";
import { Ablauf } from "../Ablauf.tsx";

export const ABSCHLUSS_SCHRITTE = ["Offene Punkte klären", "Steuern", "Abschließen", "E-Bilanz senden", "Hinterlegen"] as const;

/** Ist für das Jahr noch eine Steuerrückstellung zu buchen? Eine Erstattung bucht Haben nicht (KapgSteuern, Ablauf) */
export const rueckstellungZuBuchen = (s: KapgSteuern | null) => Boolean(s && (s.rueckstellung.kst > 0 || s.rueckstellung.gewst > 0));

/** Was die Abschluss-Seite einer GmbH oder UG schon weiß, soweit der Ablauf es braucht */
export interface AbschlussLage {
  year: number;
  closed: boolean;
  /** Offene Punkte, die den Abschluss sperren */
  fehler: number;
  /** Hebesatz und Vorträge gespeichert; eine Rückstellung, die noch zu buchen ist */
  steuern: { gespeichert: boolean; rueckstellungOffen: boolean };
  ebilanzGesendet: boolean;
  /** Frist der Hinterlegung (JJJJ-MM-TT); null im laufenden Jahr, das sich noch nicht abschließen lässt */
  hinterlegung: { frist: string; fristAbgelaufen: boolean } | null;
}

/** Was die Seite lädt, soweit der Ablauf es liest (getJahresabschluss einer GmbH oder UG) */
export interface AbschlussDaten {
  year: number;
  status: unknown;
  issues: readonly { tone: string }[];
  steuern: { gespeichert: boolean; steuern: KapgSteuern | null } | null;
  ebilanz: { sent: unknown } | null;
  hinterlegung: { frist: string; fristAbgelaufen: boolean } | null;
}

/** Der Stand aus den geladenen Daten: Nur Fehler sperren den Abschluss, ein Hinweis nicht */
export function abschlussLage(data: AbschlussDaten): AbschlussLage {
  return {
    year: data.year,
    closed: Boolean(data.status),
    fehler: data.issues.filter((i) => i.tone === "fehler").length,
    steuern: { gespeichert: Boolean(data.steuern?.gespeichert), rueckstellungOffen: rueckstellungZuBuchen(data.steuern?.steuern ?? null) },
    ebilanzGesendet: Boolean(data.ebilanz?.sent),
    hinterlegung: data.hinterlegung,
  };
}

export interface AbschlussStand {
  schritt: 1 | 2 | 3 | 4 | 5;
  /** Nur, wenn ein Schritt vor dem aktuellen nachzuholen ist */
  erledigt?: boolean[];
  /** Was als Nächstes zu tun ist, der Anker des Abschnitts dazu und, bei E-Bilanz und Hinterlegen, die Frist der Hinterlegung */
  naechster: { text: string; ziel: string; frist?: string };
  /** Nach dem Abschluss: Link zu den Ausschüttungen im Satz, kein eigener Schritt (Tristan im Issue) */
  ausschuettung: boolean;
}

/**
 * Wo der Jahresabschluss steht (#2115): erst die offenen Punkte, die den Abschluss sperren, dann Hebesatz und Vorträge samt
 * Rückstellungen, dann abschließen, die E-Bilanz senden und hinterlegen. Ob hinterlegt ist, weiß Haben nicht; der letzte
 * Schritt bleibt deshalb offen, sobald die E-Bilanz gesendet ist; die Frist der Hinterlegung nennt der Satz schon beim Schritt
 * „E-Bilanz senden“, denn gibt die Steuerberatung sie ab, kommt Haben nicht weiter (Vermerk: #2174). Hebesatz und Vorträge lassen sich nach dem Abschluss noch
 * speichern (#2119); fehlen sie dann, ist „Steuern“ wieder der aktuelle Schritt, „Abschließen“ bleibt erledigt.
 */
export function abschlussStand(lage: AbschlussLage): AbschlussStand {
  const angaben = { text: "Hebesatz und Verlustvorträge speichern", ziel: "steuern-heading" };
  if (lage.closed) {
    if (!lage.steuern.gespeichert) {
      return { schritt: 2, erledigt: [true, false, true, lage.ebilanzGesendet, false], naechster: angaben, ausschuettung: true };
    }
    const h = lage.hinterlegung;
    if (!lage.ebilanzGesendet) {
      // Gibt die Steuerberatung die E-Bilanz ab, bleibt der Ablauf hier stehen: Die Frist der Hinterlegung steht deshalb schon dabei
      const hinterlegen = h && (h.fristAbgelaufen ? `die Frist der Hinterlegung lief am ${formatDate(h.frist)} ab` : `hinterlegen bis ${formatDate(h.frist)}`);
      const naechster = { text: "E-Bilanz an das Finanzamt senden", ziel: "ebilanz-heading", ...(hinterlegen ? { frist: hinterlegen } : {}) };
      return { schritt: 4, naechster, ausschuettung: true };
    }
    const frist = h && (h.fristAbgelaufen ? `die Frist lief am ${formatDate(h.frist)} ab` : `bis ${formatDate(h.frist)}`);
    return {
      schritt: 5,
      naechster: { text: "Bilanz beim Unternehmensregister hinterlegen", ziel: "hinterlegung-heading", ...(frist ? { frist } : {}) },
      ausschuettung: true,
    };
  }
  if (lage.fehler > 0) {
    return {
      schritt: 1,
      naechster: { text: lage.fehler === 1 ? "Offenen Punkt klären" : `${lage.fehler} offene Punkte klären`, ziel: "issues-heading" },
      ausschuettung: false,
    };
  }
  if (!lage.steuern.gespeichert) return { schritt: 2, naechster: angaben, ausschuettung: false };
  if (lage.steuern.rueckstellungOffen) return { schritt: 2, naechster: { text: "Steuerrückstellungen buchen", ziel: "steuern-heading" }, ausschuettung: false };
  const abschliessen = `${lage.year} abschließen, sobald die Steuerberatung den Abschluss freigegeben hat`;
  return { schritt: 3, naechster: { text: abschliessen, ziel: "close-heading" }, ausschuettung: false };
}

/**
 * Leiste der fünf Schritte über dem Jahresabschluss, darunter der nächste Schritt mit Link zum Abschnitt. Nach dem Abschluss
 * nennt der Satz die Ausschüttung: Sie hat eine eigene Seite und folgt dem Feststellungsbeschluss.
 */
export function AbschlussAblauf({ data }: { data: AbschlussDaten }) {
  const { schritt, erledigt, naechster, ausschuettung } = abschlussStand(abschlussLage(data));
  return (
    <Ablauf
      label="Ablauf des Jahresabschlusses"
      schritte={ABSCHLUSS_SCHRITTE}
      schritt={schritt}
      erledigt={erledigt}
      satz={
        <>
          Nächster Schritt: <a href={`#${naechster.ziel}`}>{naechster.text}</a>
          {naechster.frist && `, ${naechster.frist}`}
          {ausschuettung && (
            <>
              . Nach dem Feststellungsbeschluss: <Link to="/ausschuettungen">Ausschüttung buchen</Link>
            </>
          )}
        </>
      }
    />
  );
}
