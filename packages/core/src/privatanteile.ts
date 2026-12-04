import { bruttoAnteile, type NettoSteuer } from "./beleg-anteile.ts";
import { roundHalfAwayFromZero, type Prozent } from "./money.ts";

/*
 * Der Privatanteil einer Position zurück in Prozent (#2274, aus #2275): Gespeichert ist die Entnahme als eigene Position
 * mit Netto und Steuer; das Belegformular zeigt sie als Unterzeile „davon privat“ mit dem Prozentsatz. Ein Prozentsatz
 * kommt nur heraus, wenn er nach der Regel des Abspaltens (bruttoAnteile, #2303) genau diese Beträge ergibt; sonst bleibt
 * der Betrag.
 */

/**
 * Ganzer Prozentsatz der Entnahme an ihrer Position, nur wenn er nach B2 die Entnahme exakt ergibt (R2); sonst null.
 * `gesamt` ist die Position samt Entnahme (R1). Geprüft werden der gerundete Anteil am Brutto und seine Nachbarn, weil bei
 * kleinen Beträgen die Rundung von Brutto und Steuer den Quotienten um einen Punkt verschiebt (58 + 11 Cent zu 40 % sind
 * 24 + 4 Cent, der Quotient 41 %). `nurNetto`: nur das Netto muss passen, etwa in Fremdwährung, wo die Steuer der Entnahme
 * erst mit dem Kurs nach Netto verteilt wird. Keine Entnahme ist 0 % (R4); eine Position, die ganz privat wäre, hat keinen
 * Wert, weil privatanteilAbspalten 100 % nicht kennt.
 */
export function privatanteilInProzent(gesamt: NettoSteuer, privat: NettoSteuer, nurNetto = false): Prozent | null {
  if (privat.net === 0 && privat.tax === 0) return 0;
  const brutto = gesamt.net + gesamt.tax;
  if (brutto === 0) return null;
  const quotient = (Math.abs(privat.net + privat.tax) * 100) / Math.abs(brutto);
  const mitte = roundHalfAwayFromZero(quotient);
  const kandidaten = [mitte, mitte - 1, mitte + 1, mitte - 2, mitte + 2].filter((k) => k > 0 && k < 100);
  return (
    kandidaten.find((k) => {
      const teile = bruttoAnteile(gesamt, k).private;
      return teile.net === privat.net && (nurNetto || teile.tax === privat.tax);
    }) ?? null
  );
}
