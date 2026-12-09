import { formatRateMonth, kursdatumBeleg, parseExchangeRate, previousMonthKey, rateMonth } from "@haben/core";
import { and, eq, sql } from "drizzle-orm";
import { withActor } from "../../db/actor.ts";
import { db, schema, type Db, type Tx } from "../../db/index.ts";
import { UserError } from "../../errors.ts";
import { lockCash } from "../bank/index.ts";
import { loadCompany, resolveExchangeRate } from "../stammdaten/index.ts";
import { positionenZumKurs } from "./beleg-eingabe.ts";
import { euroAmounts } from "./belegbetraege.ts";
import { totalsOf } from "./belegbuchung.ts";
import { bookDocumentIn, type Document } from "./documents.ts";
import { loadPositionen, schreibePositionen, sperreEigeneKonten } from "./positionen.ts";

/*
 * Umsatzsteuer-Umrechnungskurs eines Belegs in Fremdwährung (aus documents.ts): der Monat nach kursdatumBeleg, also nach
 * der Leistung, wenn sie am oder vor dem Belegdatum lag (#2093), sonst nach dem Belegdatum; beim innergemeinschaftlichen
 * Erwerb nach dem Monat, in dem die Erwerbsteuer entsteht (#2139).
 */

/** Was am Beleg den Monat des Kurses bestimmt */
type KursAngabe = Pick<Document, "documentDate"> & Partial<Pick<Document, "serviceFrom" | "serviceTo" | "reverseCharge">>;

/** Datum, nach dessen Monat der Beleg umgerechnet wird; null ohne Belegdatum */
export function belegKursdatum(doc: KursAngabe): string | null {
  if (!doc.documentDate) return null;
  return kursdatumBeleg({ belegdatum: doc.documentDate, leistungVon: doc.serviceFrom, leistungBis: doc.serviceTo, reverseCharge: doc.reverseCharge });
}

/** Monat (JJJJ-MM) des Kurses am Beleg; null ohne Belegdatum */
export function belegKursMonat(doc: KursAngabe): string | null {
  const datum = belegKursdatum(doc);
  return datum ? rateMonth(datum) : null;
}

/** Kurs eines Fremdwährungsbelegs für den Monat aus belegKursdatum (siehe resolveExchangeRate) */
export function resolveRate(
  q: Db | Tx,
  input: KursAngabe & { currency: string; exchangeRate: string | null; exchangeRateDate: string | null },
  previous: Pick<Document, "exchangeRate" | "exchangeRateSource"> | null,
  tageskurs: boolean,
) {
  return resolveExchangeRate(q, { ...input, date: belegKursdatum(input) }, previous, tageskurs);
}

/** Was am Beleg den Kurs trägt */
type KursStand = KursAngabe & Pick<Document, "currency" | "exchangeRate" | "exchangeRateSource" | "exchangeRateDate">;

/**
 * Monat des Kurses (JJJJ-MM) und ob der Kurs am Beleg passt. Ein übernommener USt-Kurs eines anderen Monats stammt aus der
 * Zeit vor #2093 (Belegmonat statt Leistungsmonat) und zählt wie ein fehlender, bis applyPublishedRates den richtigen übernimmt.
 */
function kursStand(doc: KursStand): { month: string; passt: boolean; alterMonat: string | null } | null {
  const datum = belegKursdatum(doc);
  if (!datum) return null;
  const month = rateMonth(datum);
  const alterMonat = doc.exchangeRateSource === "ust" && doc.exchangeRateDate !== null ? rateMonth(doc.exchangeRateDate) : null;
  return { month, passt: Boolean(doc.exchangeRate) && (alterMonat === null || alterMonat === month), alterMonat };
}

/**
 * Bis zum wievielten Tag des Folgemonats der Kurs des Vormonats als noch nicht veröffentlicht gilt: Das BMF gibt ihn am
 * ersten Arbeitstag bekannt (spätestens der 4.), dazu ein paar Tage Luft. Danach heißt ein fehlender Kurs: Er fehlt.
 */
const KURS_FRIST_TAGE = 7;

/** Kann der USt-Umrechnungskurs des Monats noch nicht veröffentlicht sein: laufender oder späterer Monat, in den ersten Tagen danach der Vormonat */
function kursNochNichtDa(month: string, todayDate: string): boolean {
  if (month >= rateMonth(todayDate)) return true;
  return month === previousMonthKey(todayDate) && Number(todayDate.slice(8, 10)) <= KURS_FRIST_TAGE;
}

/**
 * Monat (JJJJ-MM), dessen USt-Umrechnungskurs der Beleg braucht und den das BMF noch nicht veröffentlicht haben kann
 * (siehe kursNochNichtDa). Gebucht wartet der Beleg darauf (Status „wartend“). null in Euro, mit passendem Kurs, für
 * einen Monat, dessen Kurs fehlt, und bei gestattetem Tageskurs: Dort gilt der Monatskurs nicht, der Beleg braucht seinen
 * eigenen Kurs (§ 16 Abs. 6 Satz 3 UStG).
 */
export function kursAusstehend(doc: KursStand, todayDate: string, tageskurs: boolean): string | null {
  if (doc.currency === "EUR" || tageskurs) return null;
  const stand = kursStand(doc);
  return stand && !stand.passt && kursNochNichtDa(stand.month, todayDate) ? stand.month : null;
}

/** Hinweis vor dem Buchen zum Kurs eines Belegs in Fremdwährung; null = in Ordnung */
export function kursHinweis(doc: Document, todayDate: string, tageskurs = false): string | null {
  const stand = kursStand(doc);
  if (!stand) return doc.exchangeRate ? null : `Umrechnungskurs für ${doc.currency} fehlt`;
  const { month, passt, alterMonat } = stand;
  if (passt) return null;
  const fehlt = !kursNochNichtDa(month, todayDate)
    ? `Umrechnungskurs für ${doc.currency} ${formatRateMonth(month)} fehlt`
    : tageskurs
      ? `Kurs für ${formatRateMonth(month)} noch nicht veröffentlicht; mit gestattetem Tageskurs trag den Kurs von Hand ein`
      : `Kurs für ${formatRateMonth(month)} noch nicht veröffentlicht; buchst du jetzt, bucht Haben den Beleg, sobald der Kurs bekannt ist`;
  return doc.exchangeRate && alterMonat ? `${fehlt} (Monat der Leistung; der Kurs am Beleg ist der für ${formatRateMonth(alterMonat)})` : fehlt;
}

/**
 * Ungebuchte Belege in Fremdwährung ohne Kurs oder mit übernommenem USt-Kurs: den Kurs ihres Monats aus der Tabelle
 * übernehmen und in Euro umrechnen, wenn er fehlt oder sich unterscheidet. Ein wartender Beleg (gebucht, bevor der Kurs
 * veröffentlicht war) wird danach in derselben Transaktion gebucht, wie er freigegeben wurde. Stündlich und nach jeder
 * Änderung der Kurse; gibt die Zahl der umgerechneten Belege zurück.
 */
export async function applyPublishedRates(actor: string): Promise<number> {
  const open = await db
    .select()
    .from(schema.documents)
    .where(
      and(
        sql`${schema.documents.currency} <> 'EUR'`,
        // Ohne Kurs oder mit übernommenem USt-Kurs: Ändert sich der Kurs in der Tabelle (der amtliche ersetzt einen vorab
        // von Hand eingetragenen) oder der Monat, folgen ungebuchte Belege; ein eigener Kurs am Beleg bleibt
        sql`(${schema.documents.exchangeRate} is null or ${schema.documents.exchangeRateSource} = 'ust')`,
        sql`${schema.documents.lockedAt} is null`,
        sql`${schema.documents.documentDate} is not null`,
      ),
    );
  let count = 0;
  for (const candidate of open) {
    const applied = await withActor(actor, async (tx) => {
      const [doc] = await tx.select().from(schema.documents).where(eq(schema.documents.id, candidate.id)).for("update");
      if (!doc || doc.lockedAt || doc.currency === "EUR" || (doc.exchangeRate && doc.exchangeRateSource !== "ust")) return false;
      const rate = await resolveRate(tx, { ...doc, exchangeRate: null, exchangeRateDate: null }, null, false);
      // Gleicher Kurs eines anderen Monats (alter Stand vor #2093): nur der Monat am Beleg ändert sich
      const gleich = doc.exchangeRate && parseExchangeRate(doc.exchangeRate) === rate.exchangeRate && doc.exchangeRateDate === rate.exchangeRateDate;
      if (!rate.exchangeRate || gleich) return false;
      const rows = await tx.select().from(schema.documentAmounts).where(eq(schema.documentAmounts.documentId, doc.id));
      let amounts;
      try {
        amounts = euroAmounts({ currency: doc.currency, exchangeRate: rate.exchangeRate, reverseCharge: doc.reverseCharge, amounts: rows });
      } catch {
        // Umgerechnet zu groß: bleibt ohne Kurs, der Beleg zeigt es beim Speichern
        return false;
      }
      // Die Positionen folgen dem neuen Euro-Netto je Satz (#1975); ihre Konten vor dem ersten Eintrag ins Audit-Log sperren
      // Ein wartender Beleg wird gleich gebucht: Bar bezahlt die Kasse vor dem ersten Schreiben sperren (siehe lockCash)
      if (doc.status === "wartend" && doc.payment === "kasse") await lockCash(tx);
      const positionen = positionenZumKurs(await loadPositionen(doc.id, tx), amounts);
      await sperreEigeneKonten(tx, positionen);
      await tx.delete(schema.documentAmounts).where(eq(schema.documentAmounts.documentId, doc.id));
      if (amounts.length > 0) await tx.insert(schema.documentAmounts).values(amounts.map((a) => ({ documentId: doc.id, ...a })));
      await schreibePositionen(tx, doc.id, positionen);
      await tx
        .update(schema.documents)
        .set({ ...rate, ...totalsOf(amounts, doc.reverseCharge), updatedAt: new Date() })
        .where(eq(schema.documents.id, doc.id));
      if (doc.status === "wartend") await wartendBuchen(tx, doc);
      return true;
    });
    if (applied) count++;
  }
  return count;
}

/**
 * Bucht einen wartenden Beleg mit dem eben übernommenen Kurs, mit dem Gesellschafter, den der Nutzer beim Buchen gewählt
 * hat, und unter dem Nutzer, der ihn freigegeben hat: Die Buchung trägt ihn als Akteur statt `system:kurse` (GoBD,
 * Zurechnung an der Buchung). Gilt inzwischen ein gestatteter Tageskurs, oder lehnt das Buchen jetzt ab (etwa ein
 * inzwischen gemeldeter Zeitraum oder eine leere Kasse), geht der Beleg zurück auf „neu“: Der Nutzer sieht den Grund dann
 * „Vor dem Buchen“ und bucht selbst. Der Kurs bleibt übernommen.
 */
async function wartendBuchen(tx: Tx, doc: Document): Promise<void> {
  const zurueck = { status: "neu" as const, gbrPartnerNumber: null, wartendVon: null };
  if ((await loadCompany(tx)).tageskurs) {
    await tx.update(schema.documents).set(zurueck).where(eq(schema.documents.id, doc.id));
    return;
  }
  try {
    await tx.transaction(async (sp) => {
      if (doc.wartendVon) await sp.execute(sql`select set_config('haben.actor', ${doc.wartendVon}, true)`);
      await bookDocumentIn(sp, doc.id, { gbrPartnerNumber: doc.gbrPartnerNumber ?? undefined });
    });
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    await tx.update(schema.documents).set(zurueck).where(eq(schema.documents.id, doc.id));
  }
}
