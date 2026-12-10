import { type Cents, leistungsdatum } from "@haben/core";
import type { UmsatzgrenzeBestaetigung } from "../../../lib/kleinunternehmer.ts";
import type { Tx } from "../../db/index.ts";
import { today } from "../../today.ts";
import type { Invoice } from "./invoices.ts";
import { InvoiceError } from "./invoice-error.ts";

export class UmsatzgrenzeError extends InvoiceError {
  constructor(
    readonly umsatz: Cents,
    readonly rechnung: Cents,
    readonly grenze: Cents,
    readonly vorjahresumsatz?: Cents,
  ) {
    super(
      vorjahresumsatz === undefined
        ? "Bei Zahlung dieser Rechnung könnte die Kleinunternehmergrenze überschritten werden. Prüfe den Umsatz und schreibe die Rechnung von Hand fest."
        : "Der erfasste Vorjahresumsatz liegt über der Kleinunternehmergrenze. Prüfe die Besteuerung und schreibe die Rechnung von Hand fest.",
    );
  }
}

/** Vereinnahmter Umsatz für die Rückfrage, wie ihn `auswertungen` rechnet (`kleinunternehmerStand`) */
export type UmsatzStand = (
  heute: string,
  foundedOn: string | null,
  tx: Tx,
) => Promise<{ aktuell: { netto: number }; vorjahr: { netto: number }; jahresgrenze: number; vorjahresgrenzeUeberschritten: boolean }>;

/**
 * Für Storno und Korrektur: Sie sind keine Rechnung (`kind` „rechnung“), die Rückfrage entfällt dort, der Umsatz wird
 * nie gefragt.
 */
export const OHNE_UMSATZSTAND: UmsatzStand = () => {
  throw new Error("Storno und Korrektur fragen den vereinnahmten Umsatz nicht ab.");
};

/**
 * Rückfrage anhand des vereinnahmten Umsatzes und des Netto-Rechnungsbetrags. Den Umsatz rechnet `auswertungen` aus der
 * EÜR des Journals, die selbst `rechnungen` braucht (#1108); wer festschreibt, übergibt deshalb `umsatzStand`
 * (`kleinunternehmerStand`), statt dass `rechnungen` ihn importiert. Ist die Firma heute regelbesteuert, rechnet eine
 * Rechnung nach § 19 eine Leistung von vor dem Wechsel ab (#2014): Lag sie im Vorjahr, entfällt die Rückfrage; lag sie im
 * laufenden Jahr (Wechsel mitten im Jahr), gilt die Grenze dieses Jahres weiter (Abschn. 19.7 Abs. 1 Satz 2 UStAE).
 */
export async function pruefeUmsatzgrenze(
  tx: Tx,
  invoice: Pick<Invoice, "kind" | "issueDate" | "taxTreatment"> & Partial<Pick<Invoice, "serviceFrom" | "serviceTo" | "serviceDate">>,
  rechnung: number,
  firma: { foundedOn: string | null; kleinunternehmer: boolean },
  umsatzStand: UmsatzStand,
  bestaetigt?: UmsatzgrenzeBestaetigung,
): Promise<void> {
  if (invoice.kind !== "rechnung" || invoice.taxTreatment !== "kleinunternehmer" || rechnung <= 0) return;
  const heute = today();
  if (invoice.issueDate > `${heute.slice(0, 4)}-12-31`) return;
  // Beim Festschreiben steht der Leistungstag schon fest (`serviceDate`, beim Ersatz der des Originals)
  const leistung = invoice.serviceDate ?? leistungsdatum({ belegdatum: invoice.issueDate, leistungVon: invoice.serviceFrom, leistungBis: invoice.serviceTo });
  if (!firma.kleinunternehmer && leistung < `${heute.slice(0, 4)}-01-01`) return;

  const { aktuell, vorjahr, jahresgrenze, vorjahresgrenzeUeberschritten } = await umsatzStand(heute, firma.foundedOn, tx);
  if (!vorjahresgrenzeUeberschritten && aktuell.netto + rechnung <= jahresgrenze) return;
  const vorjahresumsatz = vorjahresgrenzeUeberschritten ? vorjahr.netto : undefined;
  if (
    bestaetigt?.umsatz === aktuell.netto &&
    bestaetigt.rechnung === rechnung &&
    bestaetigt.grenze === jahresgrenze &&
    bestaetigt.vorjahresumsatz === vorjahresumsatz
  )
    return;
  throw new UmsatzgrenzeError(aktuell.netto, rechnung, jahresgrenze, vorjahresumsatz);
}
