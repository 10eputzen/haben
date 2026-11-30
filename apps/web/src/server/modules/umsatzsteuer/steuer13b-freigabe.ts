import { ACCOUNTS, entstanden13b, monatsendeVon, steuer13bUmbuchung, type Steuer13b } from "@haben/core";
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/index.ts";
import { post } from "../buchhaltung/index.ts";
import { type Books, jahrGeschlossen, freigabeUmkehren, schonFreigegeben } from "./freigabe-journal.ts";
import { type Beleg13b, bisher13b, erledigt13b, gesamt13b, gleich13b, minus13b, ohne13b, plan13b } from "./steuer13b-anteil.ts";
import { hatFreigabe } from "./vorsteuer-anteile.ts";

/*
 * Steuer nach § 13b Abs. 1 UStG mit Leistung nach dem Belegmonat (#2181), zur Ausführung freigeben: Die Belegbuchung hat
 * sie geparkt; ohne Zahlung vorher entsteht sie mit Ablauf des Monats der Leistung (§ 13b Abs. 1 UStG), mit Teilleistungen
 * je Monat je Teilleistung zum Monatsende (#2182, plan13b). Beim Buchen schreibt Haben deshalb gleich die Umbuchungen zu
 * diesen Tagen (steuer13bUmbuchung), wie die Freigabe der Vorsteuer aus einem Leistungszeitraum (#693,
 * vorsteuer-freigabe.ts) und mit derselben Herkunft „freigabe“.
 *
 * Wird vorher gezahlt, entsteht der Anteil mit der Zahlung (§ 13b Abs. 4 Satz 2 UStG; die Umbuchung hängt an der Zuordnung,
 * bank/vorsteuer-ausgleich.ts). freigabe13bNachziehen gleicht danach je Voranmeldungsmonat ab: bis zum Monat des
 * Ereignisses, was dort stehen soll, und für jeden späteren Tag des Plans die Freigabe, die es dann noch braucht; ebenso
 * nach Aufhebung, Verrechnung und Ausbuchung. Eine Freigabe zum Rechnungsdatum wie bei der Vorsteuer gibt es nicht: Die
 * Steuer nach § 13b entsteht mit der Zahlung, auch vor der Rechnung.
 */

const UST_RC: readonly string[] = [ACCOUNTS.SKR03.ustRc, ACCOUNTS.SKR04.ustRc];
const VORSTEUER_RC: readonly string[] = [ACCOUNTS.SKR03.vorsteuerRc, ACCOUNTS.SKR04.vorsteuerRc];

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
 * Beim Buchen: je Tag des Plans, was dann entstanden ist, abzüglich dessen, was schon gebracht ist. `bezahltAm`: bar oder
 * privat bezahlt und getrennt gebucht (#2147); die Zahlung zum Belegdatum gibt den Rest frei. Ein Tag in einem
 * abgeschlossenen Jahr bucht nichts, sein Teil geht auf den nächsten (sonst bleibt es beim Ausgleich mit der Zahlung).
 * Liefert die erste Freigabe oder null, wenn nichts zu buchen war oder der Beleg schon Freigaben trägt.
 */
export async function freigabe13bAmAusfuehrung(tx: Tx, doc: Beleg13b, books: Books, bezahltAm: string | null = null): Promise<string | null> {
  if (!doc.documentDate) return null;
  const gesamt = await gesamt13b(tx, doc.id);
  if (ohne13b(gesamt) || (await schonFreigegeben(tx, doc.id))) return null;
  const plan = await plan13b(tx, { ...doc, documentDate: doc.documentDate }, gesamt);
  const tage = [...new Set([...plan.eintraege.map((e) => e.tag), ...(bezahltAm ? [bezahltAm] : [])])].sort();
  let stand = await bisher13b(tx, doc.id);
  let erste: string | null = null;
  for (const tag of tage) {
    const erledigt = (await erledigt13b(tx, doc.id, tag)) + (bezahltAm && bezahltAm <= tag ? doc.gross : 0);
    const ziel = entstanden13b(plan, gesamt, doc.gross, erledigt, tag);
    const teil = minus13b(ziel, stand);
    if (ohne13b(teil) || (await jahrGeschlossen(tx, tag))) continue;
    const id = await buchen(tx, books, doc, tag, teil);
    erste ??= id;
    stand = ziel;
  }
  return erste;
}

/** Noch stehende Freigaben des Belegs nach dem Tag `nach`, je mit dem, was sie umgebucht haben */
async function spaetereFreigaben(tx: Tx, documentId: string, nach: string) {
  const rows = await tx.execute<{ id: string; date: string; description: string | null; tax: number; base: number; abziehbar: number }>(sql`
    select e.id, e.date::text as date, e.description,
           coalesce(sum(l.credit - l.debit) filter (where l.account in (${UST_RC[0]!}, ${UST_RC[1]!})), 0)::int as tax,
           coalesce(sum(coalesce(l.basis, 0)) filter (where l.account in (${UST_RC[0]!}, ${UST_RC[1]!})), 0)::int as base,
           coalesce(sum(l.debit - l.credit) filter (where l.account in (${VORSTEUER_RC[0]!}, ${VORSTEUER_RC[1]!})), 0)::int as abziehbar
      from journal_entries e
      join journal_lines l on l.entry_id = e.id
     where e.source_type = 'freigabe' and e.source_id = ${documentId} and e.reverses_id is null and e.date > ${nach}::date
       and not exists (select 1 from journal_entries r where r.reverses_id = e.id)
     group by e.id, e.date, e.description`);
  return [...rows].map((r) => ({
    id: r.id,
    date: r.date,
    description: r.description,
    summe: { base: Number(r.base), tax: Number(r.tax), abziehbar: Number(r.abziehbar) },
  }));
}

/** Summe mehrerer Umbuchungen */
const summe13b = (teile: readonly Steuer13b[]): Steuer13b =>
  teile.reduce((s, t) => ({ base: s.base + t.base, tax: s.tax + t.tax, abziehbar: s.abziehbar + t.abziehbar }), { base: 0, tax: 0, abziehbar: 0 });

/**
 * Nach einem Ausgleich oder dessen Aufhebung am Tag `datum`, je Voranmeldungsmonat: Bis zum Ende seines Monats soll stehen,
 * was dann entstanden ist (entstanden13b); fehlt etwas oder steht zu viel, bucht Haben den Unterschied am Tag des
 * Ereignisses, nichts rückwirkend. Für jeden späteren Tag des Plans die Freigabe, die es dann noch braucht: Weicht die
 * stehende ab, wird sie in ihrem eigenen Monat umgekehrt und neu gebucht; sonst bleibt sie. Ohne Freigabe (abgeschlossenes
 * Jahr) passiert nichts.
 */
export async function freigabe13bNachziehen(tx: Tx, doc: Beleg13b, books: Books, datum: string): Promise<boolean> {
  if (!doc.documentDate) return false;
  if (!(await hatFreigabe(tx, doc.id))) return false;
  const gesamt = await gesamt13b(tx, doc.id);
  const plan = await plan13b(tx, { ...doc, documentDate: doc.documentDate }, gesamt);
  const monat = monatsendeVon(datum);

  let stand = entstanden13b(plan, gesamt, doc.gross, await erledigt13b(tx, doc.id, monat), monat);
  const fehlt = minus13b(stand, await bisher13b(tx, doc.id, monat));
  if (!ohne13b(fehlt)) await buchen(tx, books, doc, datum, fehlt);

  const spaeter = await spaetereFreigaben(tx, doc.id, monat);
  const planTage = plan.eintraege.map((e) => e.tag).filter((tag) => tag > monat);
  for (const tag of [...new Set([...planTage, ...spaeter.map((f) => f.date)])].sort()) {
    const ziel = planTage.includes(tag) ? entstanden13b(plan, gesamt, doc.gross, await erledigt13b(tx, doc.id, tag), tag) : stand;
    const dort = spaeter.filter((f) => f.date === tag);
    const dortSumme = summe13b(dort.map((f) => f.summe));
    // Was bis zu diesem Tag ohne seine Freigaben steht, aus dem Journal: Auch Umbuchungen aus Zahlungen zwischen den Tagen
    // des Plans zählen mit, etwa eine spätere Zahlung, die zuerst zugeordnet wurde
    const teil = minus13b(ziel, minus13b(await bisher13b(tx, doc.id, tag), dortSumme));
    if (gleich13b(teil, dortSumme)) {
      stand = ziel;
      continue;
    }
    if (await jahrGeschlossen(tx, tag)) continue;
    for (const freigabe of dort) await freigabeUmkehren(tx, books, doc.id, freigabe, freigabe.date);
    if (!ohne13b(teil)) await buchen(tx, books, doc, tag, teil);
    stand = ziel;
  }
  return true;
}
