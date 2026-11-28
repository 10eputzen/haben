/**
 * Zwischensummen auf dem Blatt (#2084): nach jeder Position mit subtotalAfter die Summe ihrer Beträge seit der vorigen
 * Zwischensumme, sonst seit der ersten Position, auch ausgeblendeter. betrag nennt den Betrag, wie ihn die Spalte zeigt;
 * zaehlt lässt Positionen aus, die nicht zur Summe gehören (im Angebot optionale und alternative). null, wo keine steht.
 */
export function zwischensummen<L extends { subtotalAfter?: boolean }>(
  lines: readonly L[],
  betrag: (line: L) => number,
  zaehlt: (line: L) => boolean = () => true,
): (number | null)[] {
  let summe = 0;
  return lines.map((line) => {
    if (zaehlt(line)) summe += betrag(line);
    if (!line.subtotalAfter) return null;
    const zwischensumme = summe;
    summe = 0;
    return zwischensumme;
  });
}
