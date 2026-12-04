import {
  betraegeAusPositionen,
  formatDecimal,
  parseEuro,
  PRIVATENTNAHME,
  restLautBeleg,
  taxOf,
  type BasisPoints,
  type Cents,
  type ExpenseCategory,
} from "@haben/core";
import { bruttoZerlegen } from "../../../lib/betragszeile.ts";

/*
 * Positionen des Belegformulars (#1975, docs/adr/belege-positionen.md): je Zeile Kategorie, Beschreibung, Betrag und
 * Satz. Der Betrag steht wahlweise brutto oder netto im Feld; gespeichert wird das Netto in Belegwährung, die Beträge je
 * Satz rechnet der Server daraus (betraegeAusPositionen). Die Steuer je Satz bleibt auf den Wert laut Beleg korrigierbar.
 */

/** Wie die Beträge der Positionen im Feld stehen; bei § 13b und Erwerb immer netto, gezahlt wird ohne Steuer */
export type Basis = "brutto" | "netto";

export interface PositionState {
  key: number;
  category: ExpenseCategory | "";
  /** Eigenes Sachkonto (#270); leer = das Konto der Kategorie */
  ownAccountId: string;
  /** Kostenstellen KOST1 und KOST2 (#313); leer = ohne */
  kost1Id: string;
  kost2Id: string;
  description: string;
  taxRate: BasisPoints;
  /** Text im Betragsfeld, brutto oder netto nach der Basis */
  betrag: string;
  /**
   * Netto in Belegwährung; null, solange der Betrag nicht lesbar ist. Gespeicherte Positionen behalten ihr Netto, bis der
   * Betrag oder der Satz sich ändert: Aus dem Brutto zurückgerechnet käme sonst ein Cent anders heraus.
   */
  net: Cents | null;
  /** Nur an einem Privatanteil: Schlüssel der Position, von der er abgeht */
  parentKey: number | null;
  /** Nur an einem vom Brutto abgespaltenen Privatanteil in Euro: seine Steuer; sonst verteilt der Server nach Netto */
  tax: Cents | null;
}

let nextKey = 1;

export function nextPositionKey(): number {
  return nextKey++;
}

/**
 * Ein Privatanteil verweist auf seine Position, steht als Unterzeile darunter und wandert mit ihr. Eine Entnahme ohne
 * Verweis (ganz privat, oder aus der Zeit vor dem Verweis) ist eine eigene Position (docs/adr/positionen-parent-id.md).
 */
export const istAnteil = (p: Pick<PositionState, "parentKey">) => p.parentKey !== null;

/** Netto eines eingegebenen Betrags; brutto zerlegt wie die Betragszeilen (bruttoZerlegen) */
export function nettoAus(betrag: Cents, taxRate: BasisPoints, basis: Basis): Cents {
  return basis === "netto" ? betrag : bruttoZerlegen(betrag, taxRate).net;
}

/** Text fürs Betragsfeld aus dem Netto; brutto mit der Steuer, die der Satz darauf rechnet */
export function betragText(net: Cents, taxRate: BasisPoints, basis: Basis): string {
  return formatDecimal(basis === "netto" ? net : net + taxOf(net, taxRate));
}

/** Liest den Betragstext; leer ist 0, unlesbar null */
function lies(text: string): Cents | null {
  return parseEuro(text.trim() || "0");
}

/** Gespeicherte Position, wie die Detailansicht sie liefert */
export interface GespeichertePosition {
  category: string | null;
  ownAccountId: string | null;
  kost1Id?: string | null;
  kost2Id?: string | null;
  description: string;
  taxRate: BasisPoints;
  net: Cents;
  tax: Cents;
  originalNet: Cents | null;
  parentId?: number | null;
}

/** Gespeicherte Beträge je Satz, in Euro und in Belegwährung */
export interface GespeicherterSatz {
  taxRate: BasisPoints;
  net: Cents;
  tax: Cents;
  originalNet: Cents | null;
  originalTax: Cents | null;
}

/** Verteilt `summe` nach `anteile` auf den Cent; ohne Grundlage (Summe der Anteile 0) null */
function verteile(summe: Cents, anteile: readonly Cents[]): Cents[] | null {
  const basis = anteile.reduce((a, b) => a + b, 0);
  if (basis === 0) return null;
  const roh = anteile.map((a) => Math.trunc((summe * a) / basis));
  const groesste = anteile.reduce((best, a, i) => (Math.abs(a) > Math.abs(anteile[best]!) ? i : best), 0);
  roh[groesste]! += summe - roh.reduce((a, b) => a + b, 0);
  return roh;
}

/**
 * Netto und Anteil an der gespeicherten Steuer des Satzes je Position, in Belegwährung (`fremd`) oder Euro. In Euro
 * verteilt der Server die Steuer schon (`tax`); in Belegwährung verteilt Haben die des Satzes nach Netto. Ein
 * festgeschriebener Altbeleg in Fremdwährung hat keine Zeilen; seine Position je Satz bekommt das Netto des Satzes.
 */
function nettoUndSteuer(positionen: readonly GespeichertePosition[], saetze: readonly GespeicherterSatz[], fremd: boolean) {
  if (!fremd) return positionen.map((p) => ({ net: p.net, tax: p.tax }));
  const satz = new Map(saetze.map((a) => [a.taxRate, a]));
  const einzig = (rate: BasisPoints) => positionen.filter((p) => p.taxRate === rate).length === 1;
  const netto = positionen.map((p) => p.originalNet ?? (einzig(p.taxRate) ? (satz.get(p.taxRate)?.originalNet ?? 0) : 0));
  const steuer = positionen.map((p, i) => taxOf(netto[i]!, p.taxRate));
  for (const [rate, a] of satz) {
    const idx = positionen.flatMap((p, i) => (p.taxRate === rate ? [i] : []));
    const verteilt =
      a.originalTax === null
        ? null
        : verteile(
            a.originalTax,
            idx.map((i) => netto[i]!),
          );
    if (!verteilt) continue;
    for (const [j, i] of idx.entries()) steuer[i] = verteilt[j]!;
  }
  return netto.map((net, i) => ({ net, tax: steuer[i]! }));
}

/**
 * Gespeicherte Positionen fürs Formular; `fremd`: Netto laut Beleg statt Euro. Brutto steht, wie es gespeichert ist:
 * Netto und Anteil an der Steuer des Satzes, so bleiben 119,00 € zu 7 % auch nach dem Neuöffnen 119,00 €.
 */
export function positionenAusDetail(
  positionen: readonly GespeichertePosition[],
  saetze: readonly GespeicherterSatz[],
  fremd: boolean,
  basis: Basis,
): PositionState[] {
  const keys = positionen.map(() => nextPositionKey());
  const werte = nettoUndSteuer(positionen, saetze, fremd);
  const geladen = positionen.map((p, i) => {
    const { net, tax } = werte[i]!;
    const parentKey = p.parentId ? (keys[p.parentId - 1] ?? null) : null;
    return {
      key: keys[i]!,
      category: (p.category ?? "") as ExpenseCategory | "",
      ownAccountId: p.ownAccountId ?? "",
      kost1Id: p.kost1Id ?? "",
      kost2Id: p.kost2Id ?? "",
      description: p.description,
      taxRate: p.taxRate,
      betrag: formatDecimal(basis === "brutto" ? net + tax : net),
      net,
      parentKey,
      // Die eigene Steuer eines Privatanteils geht mit, solange er sich nicht ändert (docs/adr/privatanteil-rundung.md),
      // auch ohne Verweis, wenn mehrere Positionen eines Satzes eine Entnahme teilen
      tax: !fremd && p.category === PRIVATENTNAHME ? p.tax : null,
    };
  });
  return anteileHinterIhrePosition(geladen);
}

/**
 * Ein Privatanteil steht direkt hinter seiner Position, so wandert er mit ihr (PositionsListe). Die Auslesung kann die
 * Anteile gesammelt ans Ende setzen; ein Anteil ohne Verweis bleibt, wo er ist.
 */
function anteileHinterIhrePosition(positionen: readonly PositionState[]): PositionState[] {
  const keys = new Set(positionen.map((p) => p.key));
  const haengt = (p: PositionState) => p.parentKey !== null && keys.has(p.parentKey);
  return positionen.flatMap((p) => (haengt(p) ? [] : [p, ...positionen.filter((a) => haengt(a) && a.parentKey === p.key)]));
}

/**
 * Sätze, deren gespeicherte Steuer als „laut Beleg“ ins Formular kommt: ausgelesen (`ausBeleg`) alle, von Hand erfasst nur
 * eine abweichende. Abweichend ist sie, wenn weder netto (Steuer aus dem Netto des Satzes) noch brutto eingegeben dasselbe
 * herauskäme; brutto heißt: Jede Position ergibt aus Netto plus ihrem Anteil an der Steuer wieder ihr Netto.
 */
export function abweichendeSteuer(
  positionen: readonly GespeichertePosition[],
  saetze: readonly GespeicherterSatz[],
  fremd: boolean,
  ausBeleg: boolean,
): GespeicherterSatz[] {
  const werte = nettoUndSteuer(positionen, saetze, fremd);
  return saetze.filter((a) => {
    if (ausBeleg) return true;
    const net = fremd ? (a.originalNet ?? 0) : a.net;
    const tax = fremd ? (a.originalTax ?? 0) : a.tax;
    if (tax === taxOf(net, a.taxRate)) return false;
    const idx = positionen.flatMap((p, i) => (p.taxRate === a.taxRate ? [i] : []));
    const ausBrutto = idx.length > 0 && idx.every((i) => nettoAus(werte[i]!.net + werte[i]!.tax, a.taxRate, "brutto") === werte[i]!.net);
    return !ausBrutto;
  });
}

/** Eine Position nach einer Eingabe: Betrag oder Satz rechnen das Netto neu, dann fällt eine eigene Steuer weg */
export function aenderePosition(p: PositionState, patch: Partial<Omit<PositionState, "key">>, basis: Basis): PositionState {
  // Eine eigene Steuer gibt es nur an einer Privatentnahme (mitSteuer); mit einer anderen Kategorie fällt sie weg
  const next = { ...p, ...patch, ...(patch.category !== undefined && patch.category !== PRIVATENTNAHME ? { tax: null } : {}) };
  const betragGeaendert = patch.betrag !== undefined && patch.betrag !== p.betrag;
  // Brutto bleibt beim Wechsel des Satzes stehen, das Netto folgt; netto bleibt das Netto
  const satzGeaendert = patch.taxRate !== undefined && patch.taxRate !== p.taxRate && basis === "brutto";
  if (!betragGeaendert && !satzGeaendert) return next;
  const gelesen = lies(next.betrag);
  return { ...next, net: gelesen === null ? null : nettoAus(gelesen, next.taxRate, basis), tax: null };
}

/** Eine Position der Liste ändern; ein anderer Satz gilt auch für ihre Privatanteile, ein Anteil hat den Satz seiner Position */
export function aenderePositionen(
  positionen: readonly PositionState[],
  key: number,
  patch: Partial<Omit<PositionState, "key">>,
  basis: Basis,
): PositionState[] {
  const alt = positionen.find((p) => p.key === key);
  const anteil = positionen.find((p) => p.parentKey === key);
  // Ganz privat: Der Anteil geht in der Position auf, eine Entnahme hat keinen Privatanteil (verweisIssues). Brutto
  // eingegeben zählen die Bruttobeträge, so bleibt die Summe des Belegs auf den Cent (docs/adr/privatanteil-rundung.md).
  // Ist ein Betrag nicht lesbar, steht der Anteil für sich, statt an einer Entnahme zu hängen
  if (alt && anteil && patch.category === PRIVATENTNAHME) {
    const brutto = basis === "brutto" ? [lies(alt.betrag), lies(anteil.betrag)] : null;
    if (alt.net === null || anteil.net === null || brutto?.some((b) => b === null)) {
      return positionen.map((p) => (p.key === key ? aenderePosition(p, patch, basis) : p.key === anteil.key ? { ...p, parentKey: null } : p));
    }
    // Brutto zählt das Brutto: das Netto zerlegt wie eine Eingabe, sonst hielte das Neuöffnen eine Steuer für abweichend
    const net = brutto ? nettoAus(brutto[0]! + brutto[1]!, alt.taxRate, "brutto") : alt.net + anteil.net;
    const betrag = brutto ? formatDecimal(brutto[0]! + brutto[1]!) : betragText(net, alt.taxRate, basis);
    const ganz = { ...aenderePosition(alt, patch, basis), net, betrag, tax: null };
    return positionen.flatMap((p) => (p.key === key ? [ganz] : p.key === anteil.key ? [] : [p]));
  }
  const satz = alt && patch.taxRate !== undefined && patch.taxRate !== alt.taxRate ? patch.taxRate : null;
  return positionen.map((p) => {
    if (p.key === key) return aenderePosition(p, patch, basis);
    if (satz === null || p.parentKey !== key || p.net === null) return p;
    return { ...aenderePosition(p, { taxRate: satz }, basis), tax: null };
  });
}

/** Die Sätze, deren Beträge eine Änderung der Position berührt (Betrag, Satz oder Verschmelzen zu Privatentnahme) */
export function beruehrteSaetze(p: PositionState | undefined, patch: Partial<Omit<PositionState, "key">>): BasisPoints[] {
  if (!p) return [];
  const saetze: BasisPoints[] = [];
  if (patch.betrag !== undefined && patch.betrag !== p.betrag) saetze.push(p.taxRate);
  if (patch.taxRate !== undefined && patch.taxRate !== p.taxRate) saetze.push(p.taxRate, patch.taxRate);
  if (patch.category === PRIVATENTNAHME && p.category !== PRIVATENTNAHME) saetze.push(p.taxRate);
  return saetze;
}

/** Brutto ↔ netto: die Texte neu aus dem Netto, das Netto bleibt; ein leeres Feld bleibt leer, sonst zählte die Zeile */
export function wechsleBasis(positionen: PositionState[], basis: Basis): PositionState[] {
  return positionen.map((p) => (p.net === null || p.betrag.trim() === "" ? p : { ...p, betrag: betragText(p.net, p.taxRate, basis) }));
}

/** Leere Position; Kategorie, Konto, Kostenstellen und Satz der letzten Position, die kein Privatanteil ist */
export function neuePosition(positionen: readonly PositionState[], satz: BasisPoints, betrag = ""): PositionState {
  const vorige = positionen.findLast((p) => !istAnteil(p));
  return {
    key: nextPositionKey(),
    category: vorige?.category ?? "",
    ownAccountId: vorige?.ownAccountId ?? "",
    kost1Id: vorige?.kost1Id ?? "",
    kost2Id: vorige?.kost2Id ?? "",
    description: "",
    taxRate: vorige?.taxRate ?? satz,
    betrag,
    net: lies(betrag) ?? 0,
    parentKey: null,
    tax: null,
  };
}

/**
 * Position für den Rest zum Gesamt laut Beleg, wie eine neue Position. Der Rest ist ein Brutto; davon ist Netto, was die
 * Steuer nicht schon deckt: Steht die Steuer des Satzes laut Beleg fest (`steuerFest`) oder schuldet man sie selbst
 * (§ 13b, Erwerb, gezahlt wird netto), ist der ganze Rest Netto, sonst teilt Haben ihn in Netto und Steuer auf
 */
export function restPosition(
  positionen: readonly PositionState[],
  satz: BasisPoints,
  rest: Cents,
  basis: Basis,
  ohneSteuer: (taxRate: BasisPoints) => boolean,
): PositionState {
  const neu = neuePosition(positionen, satz);
  const fest = ohneSteuer(neu.taxRate);
  const net = fest ? rest : basis === "brutto" ? bruttoZerlegen(rest, neu.taxRate).net : nettoFuerRest(positionen, neu.taxRate, rest);
  // Brutto steht der Rest selbst im Feld; die Steuer der Position ist dann Brutto minus Netto (saetzeDerPositionen)
  return { ...neu, net, betrag: formatDecimal(basis === "brutto" ? rest : net) };
}

/**
 * Was nach der Rest-Position noch fehlt, in Steuer des Satzes: Netto eingegeben ergibt nicht jeder Rest ein Netto, dessen
 * Steuer auf den Cent passt (119,00 € zu 7 %: 111,21 € ergeben 118,99 €, 111,22 € ergeben 119,01 €). 0, wenn es aufgeht.
 */
export function restSteuerAusgleich(positionen: readonly PositionState[], neu: PositionState, rest: Cents, steuer: SteuerLautBeleg, basis: Basis): Cents {
  const steuerDesSatzes = (liste: readonly PositionState[]) => saetzeDerPositionen(liste, steuer, basis)?.find((s) => s.taxRate === neu.taxRate)?.tax ?? 0;
  const zuwachs = (neu.net ?? 0) + steuerDesSatzes([...positionen, neu]) - steuerDesSatzes(positionen);
  return rest - zuwachs;
}

/**
 * Netto eingegeben rechnet Haben die Steuer aus dem Netto des ganzen Satzes (saetzeDerPositionen): Das Netto des Rests ist
 * das, mit dem Netto und neue Steuer des Satzes zusammen den Rest ergeben, auf den Cent, wo es eins gibt
 */
function nettoFuerRest(positionen: readonly PositionState[], taxRate: BasisPoints, rest: Cents): Cents {
  const satzNetto = gefuellt(positionen).reduce((s, p) => (p.taxRate === taxRate ? s + (p.net ?? 0) : s), 0);
  const geschaetzt = bruttoZerlegen(rest, taxRate).net;
  const ergibt = (n: Cents) => n + taxOf(satzNetto + n, taxRate) - taxOf(satzNetto, taxRate);
  return [0, -1, 1, -2, 2].map((d) => geschaetzt + d).find((n) => ergibt(n) === rest) ?? geschaetzt;
}

/**
 * Eine Position ohne Betrag und Beschreibung zählt nicht: nicht gespeichert, nicht gerechnet. Die Kategorie allein reicht
 * nicht, die übernimmt eine neue Zeile von der vorigen.
 */
const leer = (p: PositionState) => p.description.trim() === "" && p.betrag.trim() === "";

/** Die Positionen, die zählen */
export const gefuellt = (positionen: readonly PositionState[]) => positionen.filter((p) => !leer(p));

/** Sind alle Beträge lesbar? */
export const lesbar = (positionen: readonly PositionState[]) => positionen.every((p) => p.net !== null);

/** Steuer laut Beleg je Satz als Text; leer = wie der Satz aus dem Netto rechnet */
export type SteuerLautBeleg = Record<number, string>;

/**
 * Beträge je Satz aus den Positionen in Belegwährung: Netto summiert, Steuer laut Beleg, wo sie eingetragen ist, sonst
 * gerechnet. Brutto eingegeben ist das die Summe aus Brutto minus Netto, so ergeben 119,00 € zu 7 % auch 119,00 € (111,21 €
 * und 7,79 €, nicht die 7,78 € aus dem Netto); netto eingegeben die Steuer aus dem Netto des Satzes. null, solange ein Betrag
 * nicht lesbar ist.
 */
export function saetzeDerPositionen(
  positionen: readonly PositionState[],
  steuer: SteuerLautBeleg,
  basis: Basis,
): { taxRate: BasisPoints; net: Cents; tax: Cents; berechnet: Cents }[] | null {
  const zaehlen = gefuellt(positionen);
  if (!lesbar(zaehlen)) return null;
  const brutto = basis === "brutto" ? zaehlen.map((p) => lies(p.betrag)) : null;
  if (brutto?.some((b) => b === null)) return null;
  return betraegeAusPositionen(zaehlen.map((p) => ({ taxRate: p.taxRate, net: p.net! }))).map((s) => {
    const berechnet = brutto ? zaehlen.reduce((summe, p, i) => (p.taxRate === s.taxRate ? summe + brutto[i]! - p.net! : summe), 0) : taxOf(s.net, s.taxRate);
    const text = steuer[s.taxRate]?.trim();
    const korrektur = text ? parseEuro(text) : null;
    return { ...s, tax: korrektur ?? berechnet, berechnet };
  });
}

/** Rest zum Gesamt laut Beleg; null ohne Gesamt oder solange etwas nicht lesbar ist */
export function restZumBeleg(saetze: readonly { net: Cents; tax: Cents }[] | null, gesamtText: string, steuerSelbstBerechnet: boolean): Cents | null {
  const gesamt = gesamtLautBeleg(gesamtText);
  if (saetze === null || gesamt === null || gesamt === undefined) return null;
  return restLautBeleg(gesamt, saetze, steuerSelbstBerechnet);
}

/**
 * Fehlt der Rest noch (true) oder ist zu viel verteilt (false)? Es fehlt, was dasselbe Vorzeichen wie das Gesamt hat: Bei einer
 * Gutschrift über −119,00 € fehlen nach −59,50 € noch −59,50 €
 */
export const restFehlt = (rest: Cents, gesamt: Cents) => (gesamt < 0 ? rest < 0 : rest > 0);

/** Gesamt laut Beleg aus dem Feld: null = leer (kein Abgleich), undefined = unlesbar */
export function gesamtLautBeleg(text: string): Cents | null | undefined {
  if (!text.trim()) return null;
  return parseEuro(text) ?? undefined;
}

/** Was saveDocument als `positions` bekommt; `parentId` ist der Platz (ab 1) der Ausgangsposition in derselben Liste */
export function positionenFuerSpeichern(positionen: readonly PositionState[]) {
  const zaehlen = gefuellt(positionen);
  const platz = new Map(zaehlen.map((p, i) => [p.key, i + 1]));
  return zaehlen.map((p) => ({
    category: (p.category || null) as ExpenseCategory | null,
    ownAccountId: p.ownAccountId || null,
    kost1Id: p.kost1Id || null,
    kost2Id: p.kost2Id || null,
    taxRate: p.taxRate,
    net: p.net ?? 0,
    tax: p.tax,
    description: p.description.trim(),
    parentId: p.parentKey === null ? null : (platz.get(p.parentKey) ?? null),
  }));
}
