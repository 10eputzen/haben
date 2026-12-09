import {
  AUFLADUNG,
  aufladungFehler,
  aufladungPosting,
  kategorieFehler,
  kategoriePosting,
  kategorieText,
  type Cents,
  type DirektKategorie,
  type KategorieAngabe,
  type Kontenrahmen,
  type PostingLine,
  inBasisPoints,
} from "@haben/core";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { UserError } from "../../errors.ts";
import { schema, type Tx } from "../../db/index.ts";
import { ownAccountAssignmentProblem } from "../eigene-konten/index.ts";
import { kleinunternehmerForMonth } from "../stammdaten/index.ts";

/*
 * „Direkt buchen“ auf eine Einnahme- oder Ausgabekategorie mit Steuersatz (Roadmap Platz 1, #324): Kontierung und Buchung
 * aus packages/core/src/direkt-kategorie.ts, hier dazu der Kleinunternehmer-Stand im Monat der Zahlung.
 */

export class KategorieError extends UserError {}

/**
 * Welche Kategorien es gibt, prüft kategorieFehler; die Ausgabekategorien wachsen, gebuchte bleiben gültig.
 * `ownAccountId` ist das eigene Aufwandskonto einer Ausgabe (#270); die Oberfläche führt das leere Feld als leere
 * Zeichenkette, deshalb wird sie hier vor der Prüfung zu `undefined` — sonst lehnte `z.uuid()` jede gewöhnliche
 * Kategoriebuchung ab.
 */
export const kategorieAngabeSchema = z.object({
  kategorie: z.string().min(1).max(40),
  steuersatz: inBasisPoints(z.number().int().min(0).max(10_000)),
  ownAccountId: z.preprocess((wert) => (wert === "" ? undefined : wert), z.uuid().nullish()),
});

export interface Kategoriebuchung {
  lines: PostingLine[];
  description: string;
  /** Die Felder, die an der Zuordnung landen; `ownAccountId` muss hier stehen, sonst schreibt sie das Feld nie (#270) */
  target: { category: DirektKategorie; taxRate: number; ownAccountId: string | null };
}

/** Ein eigenes Aufwandskonto aufgelöst: ID für den Vorschlagsweg, Nummer, Elternkategorie und Name für Anzeige und Buchung */
async function eigenesKonto(tx: Tx, id: string) {
  const [konto] = await tx
    .select({
      id: schema.ownAccounts.id,
      account: schema.ownAccounts.account,
      name: schema.ownAccounts.name,
      parentCategory: schema.ownAccounts.parentCategory,
    })
    .from(schema.ownAccounts)
    .where(eq(schema.ownAccounts.id, id));
  return konto ?? null;
}

/** Buchung eines Teils eines Umsatzes auf eine Kategorie; lehnt ab, was ohne Beleg nicht richtig zu buchen ist */
export async function kategoriebuchung(
  tx: Tx,
  kontenrahmen: Kontenrahmen,
  bank: { bookingDate: string; counterpartyName: string },
  eingabe: z.infer<typeof kategorieAngabeSchema>,
  amount: Cents,
  kostenstellen?: Pick<PostingLine, "kost1" | "kost2">,
): Promise<Kategoriebuchung> {
  // Eigenes Aufwandskonto (#270): geprüft an einer Stelle (Kontenrahmen, Elternkategorie, Archivstand), dann aufgelöst —
  // ohne stilles Zurückfallen auf das Konto der Kategorie
  const ownAccountId = eingabe.ownAccountId ?? null;
  const problem = await ownAccountAssignmentProblem(tx, ownAccountId, eingabe.kategorie);
  if (problem) throw new KategorieError(problem);
  const eigenes = ownAccountId === null ? null : await eigenesKonto(tx, ownAccountId);
  const angabe: KategorieAngabe = { kategorie: eingabe.kategorie as DirektKategorie, steuersatz: eingabe.steuersatz, ownAccount: eigenes };
  // Stand am Ende des Monats der Zahlung, wie die Voranmeldung ihn liest (computeVatFigures)
  const kleinunternehmer = await kleinunternehmerForMonth(Number(bank.bookingDate.slice(0, 4)), Number(bank.bookingDate.slice(5, 7)), tx);
  const fehler = kategorieFehler(angabe, kleinunternehmer);
  if (fehler) throw new KategorieError(fehler);
  return {
    lines: kategoriePosting(angabe, amount, kontenrahmen, kostenstellen),
    description: `${bank.counterpartyName || "Bankumsatz"} · ${kategorieText(angabe)}`,
    target: { category: angabe.kategorie, taxRate: angabe.steuersatz, ownAccountId },
  };
}

/**
 * Aufladung eines Guthabens (#1356): eine Zahlung ohne Beleg an einen Anbieter, bei dem das Geld als Guthaben liegt und
 * erst über eine spätere Rechnung verbraucht wird. Gebucht wie „Direkt buchen“ mit 0 %: Bank gegen das Konto der
 * Pflicht-Kostenkategorie, keine Vorsteuer, kein Beleg. Einen Steuersatz nimmt sie nicht an, auch keinen mitgegebenen:
 * Die Aufladung selbst trägt keine Umsatzsteuer (§ 3 Abs. 15 UStG), Vorsteuer entsteht erst mit der Rechnung über die
 * Leistung (§ 15 Abs. 1 Satz 1 Nr. 1 Satz 2 UStG).
 */
export function aufladungBuchung(
  bank: { counterpartyName: string },
  eingabe: z.infer<typeof kategorieAngabeSchema>,
  amount: Cents,
  kontenrahmen: Kontenrahmen,
): Kategoriebuchung {
  // Ein mitgegebenes eigenes Aufwandskonto (#270) wird abgelehnt, nicht still ignoriert: Vor dem Cast, weil der
  // Aufladungspfad kein Konto auflöst und die aufgelöste Angabe es sonst gar nicht mehr sähe
  if (eingabe.ownAccountId) {
    throw new KategorieError("Eine Aufladung bucht auf das Konto ihrer Kategorie; ein eigenes Aufwandskonto gibt es hier nicht.");
  }
  // Ein mitgegebener Steuersatz wird abgelehnt, nicht still auf 0 gesetzt: Er wäre erfunden
  const angabe = eingabe as KategorieAngabe;
  const fehler = aufladungFehler(angabe);
  if (fehler) throw new KategorieError(fehler);
  return {
    lines: aufladungPosting(angabe, amount, kontenrahmen),
    // Die Aufladung steht vorn im Buchungstext: Daran erkennt der Archivabgleich ihre Zeile im DATEV-Stapel wieder,
    // auch wenn DATEV den Text auf 60 Zeichen kürzt (#1356)
    description: `${AUFLADUNG.text}: ${kategorieText(angabe)} · ${bank.counterpartyName || "Bankumsatz"}`,
    target: { category: angabe.kategorie, taxRate: 0, ownAccountId: null },
  };
}
