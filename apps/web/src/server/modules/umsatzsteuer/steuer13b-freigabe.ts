import { ausfuehrungstag13b, steuer13bUmbuchung, type Steuer13b } from "@haben/core";
import type { Tx } from "../../db/index.ts";
import { post } from "../buchhaltung/index.ts";
import { type Books, jahrGeschlossen, offeneFreigaben, freigabeUmkehren, schonFreigegeben } from "./freigabe-journal.ts";
import { ohne13b, rest13b } from "./steuer13b-anteil.ts";
import { hatFreigabe } from "./vorsteuer-anteile.ts";

/*
 * Steuer nach § 13b Abs. 1 UStG mit Leistung nach dem Belegmonat (#2181), zur Ausführung freigeben: Die Belegbuchung hat
 * sie geparkt; ohne Zahlung vorher entsteht sie mit Ablauf des Monats der Leistung (§ 13b Abs. 1 UStG). Beim Buchen
 * schreibt Haben deshalb gleich die Umbuchung zu diesem Tag (steuer13bUmbuchung), wie die Freigabe der Vorsteuer aus
 * einem Leistungszeitraum (#693, vorsteuer-freigabe.ts) und mit derselben Herkunft „freigabe“.
 *
 * Wird vorher gezahlt, entsteht der Anteil mit der Zahlung (§ 13b Abs. 4 Satz 2 UStG; die Umbuchung hängt an der Zuordnung,
 * bank/vorsteuer-ausgleich.ts). freigabe13bNachziehen nimmt dann die vorausdatierte Freigabe in ihrem eigenen Monat
 * zurück und schreibt den Rest wieder zum Ausführungstag fest; ebenso nach Aufhebung, Verrechnung und Ausbuchung. Eine
 * Freigabe zum Rechnungsdatum wie bei der Vorsteuer gibt es nicht: Die Steuer nach § 13b entsteht mit der Zahlung, auch
 * vor der Rechnung.
 */

/** Beleg, wie die Freigabe ihn für Tag, Text und Quelle braucht */
export interface Beleg13b {
  id: string;
  documentDate: string | null;
  serviceFrom: string | null;
  serviceTo: string | null;
  invoiceNumber: string | null;
  supplierName: string | null;
}

const ausfuehrung = (doc: Beleg13b & { documentDate: string }) =>
  ausfuehrungstag13b({ belegdatum: doc.documentDate, leistungVon: doc.serviceFrom, leistungBis: doc.serviceTo });

async function buchen(tx: Tx, books: Books, doc: Beleg13b, date: string, anteil: Steuer13b): Promise<string> {
  return await post(tx, books, {
    date,
    description: `Steuer nach § 13b zur Ausführung: ${doc.supplierName ?? "Beleg"}${doc.invoiceNumber ? ` · ${doc.invoiceNumber}` : ""}`,
    sourceType: "freigabe",
    sourceId: doc.id,
    lines: steuer13bUmbuchung(anteil, books.kontenrahmen),
  });
}

/**
 * Beim Buchen: der ganze noch geparkte Teil zum Ablauf des Monats der Leistung. Null ohne Rest, wenn schon freigegeben
 * oder wenn das Jahr der Ausführung abgeschlossen ist (dann bleibt es beim Ausgleich mit der Zahlung).
 */
export async function freigabe13bAmAusfuehrung(tx: Tx, doc: Beleg13b, books: Books): Promise<string | null> {
  if (!doc.documentDate) return null;
  const am = ausfuehrung({ ...doc, documentDate: doc.documentDate });
  const rest = await rest13b(tx, doc.id);
  if (ohne13b(rest)) return null;
  if (await schonFreigegeben(tx, doc.id)) return null;
  if (await jahrGeschlossen(tx, am)) return null;
  return await buchen(tx, books, doc, am, rest);
}

/**
 * Nach einem Ausgleich oder dessen Aufhebung am Tag `datum`: Vor der Ausführung die Freigaben zum Ausführungstag in ihrem
 * Monat zurücknehmen und den Rest dort neu freigeben; an oder nach ihr den Rest am Tag des Ereignisses, nichts
 * rückwirkend. Ohne Freigabe (abgeschlossenes Jahr) passiert nichts.
 */
export async function freigabe13bNachziehen(tx: Tx, doc: Beleg13b, books: Books, datum: string): Promise<boolean> {
  if (!doc.documentDate) return false;
  const am = ausfuehrung({ ...doc, documentDate: doc.documentDate });
  if (!(await hatFreigabe(tx, doc.id))) return false;
  if (datum >= am) {
    const rest = await rest13b(tx, doc.id);
    if (!ohne13b(rest)) await buchen(tx, books, doc, datum, rest);
    return true;
  }
  // Nur die Freigabe zum Ausführungstag: Eine Freigabe nach ihm hat ein Ereignis nach der Ausführung an seinem Tag gebucht
  // (etwa eine Aufhebung); sie gleicht dessen Umbuchung im selben Monat aus und bleibt dort
  for (const freigabe of await offeneFreigaben(tx, doc.id)) {
    if (freigabe.date === am) await freigabeUmkehren(tx, books, doc.id, freigabe, freigabe.date);
  }
  const rest = await rest13b(tx, doc.id);
  if (ohne13b(rest) || (await jahrGeschlossen(tx, am))) return true;
  await buchen(tx, books, doc, am, rest);
  return true;
}
