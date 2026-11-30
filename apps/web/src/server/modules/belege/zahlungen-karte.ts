/**
 * Ob der Beleg die Karte „Zahlungen“ bekommt (#2187): gebucht, nicht storniert und über das Geschäftskonto oder bar
 * bezahlt. Privat oder vom Gesellschafter Bezahltes hat keine Zahlung in Haben, ein Entwurf noch keine.
 */
export function zeigtZahlungen(doc: { lockedAt: Date | string | null; payment: "bank" | "privat" | "kasse" }, storniert: boolean): boolean {
  return doc.lockedAt !== null && !storniert && doc.payment !== "privat";
}
