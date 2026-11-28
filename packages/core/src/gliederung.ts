// Gliederung der Positionen auf dem Blatt (#2084): Überschrift über einer Position, Zwischensumme danach
import { alternativeMain, chosenLines, type QuoteLineKind } from "./angebotspositionen.ts";

/** Was eine Position zur Gliederung trägt; ausgeblendete Preise brauchen hier nichts */
export interface LineLayout {
  /** Überschrift über der Position; leer oder fehlend = keine */
  heading?: string;
  /** Zwischensumme nach der Position */
  subtotalAfter?: boolean;
}

/**
 * Zwischensummen: nach jeder Position mit subtotalAfter die Summe ihrer Beträge seit der vorigen Zwischensumme, sonst
 * seit der ersten Position, auch ausgeblendeter. amount nennt den Betrag, wie ihn die Spalte zeigt; counts lässt
 * Positionen aus, die nicht zur Summe gehören (im Angebot optionale und alternative). null, wo keine steht.
 */
export function lineSubtotals<L extends LineLayout>(
  lines: readonly L[],
  amount: (line: L) => number,
  counts: (line: L) => boolean = () => true,
): (number | null)[] {
  let sum = 0;
  return lines.map((line) => {
    if (counts(line)) sum += amount(line);
    if (!line.subtotalAfter) return null;
    const subtotal = sum;
    sum = 0;
    return subtotal;
  });
}

/**
 * Positionen nach einer Auswahl, etwa der des Kunden im Angebot: Eine weggefallene Position gibt ihre Überschrift an die
 * nächste bleibende Position ihres Abschnitts weiter (bis zur nächsten Überschrift) und ihre Zwischensumme an die vorige
 * bleibende Position ihres Blocks (seit der vorigen Zwischensumme). Bleibt dort keine, fällt sie mit weg.
 */
export function keepLayout<L extends LineLayout>(lines: readonly L[], kept: (line: L) => boolean): L[] {
  const result: L[] = [];
  let pendingHeading: string | null = null;
  // Letzte bleibende Position des laufenden Blocks; null nach einer Zwischensumme
  let lastInBlock: number | null = null;
  for (const line of lines) {
    const heading = line.heading?.trim() ?? "";
    // Eine neue Überschrift beginnt einen Abschnitt; eine noch nicht vergebene aus dem alten fällt weg
    if (heading) pendingHeading = null;
    if (kept(line)) {
      result.push(!heading && pendingHeading ? { ...line, heading: pendingHeading } : { ...line });
      pendingHeading = null;
      lastInBlock = line.subtotalAfter ? null : result.length - 1;
      continue;
    }
    if (heading) pendingHeading = heading;
    if (line.subtotalAfter) {
      if (lastInBlock !== null) result[lastInBlock] = { ...result[lastInBlock]!, subtotalAfter: true };
      lastInBlock = null;
    }
  }
  return result;
}

/**
 * Positionen des Auftrags nach der Auswahl des Kunden im Angebot, mit ihrer Gliederung: Eine gewählte Alternative tritt
 * mit Überschrift und Zwischensumme an die Stelle ihrer Hauptposition; für die übrigen nicht gewählten Positionen gilt
 * keepLayout. Überall, wo Positionen nach der Auswahl wegfallen (Auftragsbestätigung, Lieferschein, Rechnung).
 */
export function chosenWithLayout<L extends LineLayout & { position: number; kind: QuoteLineKind | null }>(lines: L[], choices: number[]): L[] {
  const chosen = new Set(chosenLines(lines, choices).map((line) => line.position));
  // Hauptposition → die gewählte Alternative, die an ihre Stelle tritt
  const replacedBy = new Map<number, number>();
  for (const line of lines) {
    const main = line.kind === "alternative" && chosen.has(line.position) ? alternativeMain(lines, line.position) : null;
    if (main !== null && !chosen.has(main)) replacedBy.set(main, line.position);
  }
  const mainOf = new Map([...replacedBy].map(([main, alternative]) => [alternative, lines.find((line) => line.position === main)!]));
  const handedOver = lines.map((line) => {
    if (replacedBy.has(line.position)) return { ...line, heading: "", subtotalAfter: false };
    const main = mainOf.get(line.position);
    if (!main) return line;
    return { ...line, heading: line.heading?.trim() ? line.heading : main.heading, subtotalAfter: Boolean(line.subtotalAfter || main.subtotalAfter) };
  });
  return keepLayout(handedOver, (line) => chosen.has(line.position));
}
