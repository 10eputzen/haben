import { ACCOUNTS, anteil13b, type Steuer13b } from "@haben/core";
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/index.ts";
import { ausfuehrungMitFreigabe, steuerlichAusgeglichen, ZWISCHENKONTEN } from "./vorsteuer-anteile.ts";

/*
 * Wie viel der geparkten Steuer nach § 13b eines Belegs gerade entsteht (#2181): Die EU-Leistung wird in einem Monat nach
 * dem Belegmonat ausgeführt; die Belegbuchung hat die Steuer auf SKR03 1725 / SKR04 3865 und die Vorsteuer daraus mit VSt13b
 * auf das Zwischenkonto gelegt. Eine Zahlung (Verrechnung, Kursdifferenz nach der Ausführung) vor der Ausführung bringt
 * ihren Anteil in ihren Monat (§ 13b Abs. 4 Satz 2 UStG), der Rest entsteht mit Ablauf des Monats der Leistung
 * (steuer13b-freigabe.ts). Fortgeschrieben wie bei der Vorsteuer aus #693 (vorsteuer-anteile.ts): Ziel kumuliert minus
 * dem, was die Umbuchungen im Journal schon gebracht haben.
 */

const UST_RC: readonly string[] = [ACCOUNTS.SKR03.ustRc, ACCOUNTS.SKR04.ustRc];
const VORSTEUER_RC: readonly string[] = [ACCOUNTS.SKR03.vorsteuerRc, ACCOUNTS.SKR04.vorsteuerRc];
const UST_PARK: readonly string[] = [ACCOUNTS.SKR03.ustRcNochNichtEntstanden, ACCOUNTS.SKR04.ustRcNochNichtEntstanden];

const NULL13B: Steuer13b = { base: 0, tax: 0, abziehbar: 0 };

export const ohne13b = (s: Steuer13b) => s.base === 0 && s.tax === 0 && s.abziehbar === 0;

export const minus13b = (a: Steuer13b, b: Steuer13b): Steuer13b => ({ base: a.base - b.base, tax: a.tax - b.tax, abziehbar: a.abziehbar - b.abziehbar });

/**
 * Was die Belegbuchung geparkt hat: Steuer im Haben der geparkten Umsatzsteuer, abziehbar im Soll des Zwischenkontos mit
 * VSt13b. Die Bemessungsgrundlage ist das ganze Netto des Belegs (Kz 46 voll, auch der private Teil, #542); Privatanteil
 * und Teilabzug stecken schon im abziehbaren Teil der Buchung.
 */
export async function gesamt13b(tx: Tx, documentId: string): Promise<Steuer13b> {
  const [row] = await tx.execute<{ tax: number; abziehbar: number; base: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where l.account in (${UST_PARK[0]!}, ${UST_PARK[1]!})), 0)::int as tax,
           coalesce(sum(l.debit - l.credit) filter (where l.account in (${ZWISCHENKONTEN[0]!}, ${ZWISCHENKONTEN[1]!}) and l.tax_code = 'VSt13b'), 0)::int as abziehbar,
           (select coalesce(sum(net), 0) from document_amounts where document_id = ${documentId})::int as base
      from journal_lines l
      join journal_entries e on e.id = l.entry_id
     where e.source_type = 'document' and e.source_id = ${documentId} and e.reverses_id is null`);
  return row ? { base: Number(row.base), tax: Number(row.tax), abziehbar: Number(row.abziehbar) } : NULL13B;
}

/**
 * Was die Umbuchungen zu diesem Beleg schon in die Voranmeldung gebracht haben: Steuer und Bemessungsgrundlage an der
 * Umsatzsteuer § 13b, die Vorsteuer § 13b, mit Gegenbuchungen netto. Gelesen werden Zuordnungen, Verrechnungen,
 * Ausbuchungen und Freigaben des Belegs; `vor` nur Umbuchungen vor diesem Tag: ohne die Freigabe zum Ausführungstag, die
 * beim Buchen schon im Journal steht, und ohne die Gegenbuchung einer Aufhebung nach der Ausführung, deren Zuordnung das
 * Ziel bis zur Ausführung weiter als gezahlt zählt (wie bisherUmgebucht in vorsteuer-anteile.ts).
 */
export async function bisher13b(tx: Tx, documentId: string, vor: string | null = null): Promise<Steuer13b> {
  const [row] = await tx.execute<{ tax: number; base: number; abziehbar: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where l.account in (${UST_RC[0]!}, ${UST_RC[1]!})), 0)::int as tax,
           coalesce(sum(coalesce(l.basis, 0)) filter (where l.account in (${UST_RC[0]!}, ${UST_RC[1]!})), 0)::int as base,
           coalesce(sum(l.debit - l.credit) filter (where l.account in (${VORSTEUER_RC[0]!}, ${VORSTEUER_RC[1]!})), 0)::int as abziehbar
      from journal_lines l
      join journal_entries e on e.id = l.entry_id
     where ((e.source_type = 'allocation' and e.source_id in (select id from allocations where document_id = ${documentId}))
         or (e.source_type = 'verrechnung' and e.source_id in (select id from document_settlements where document_id = ${documentId}))
         or (e.source_type = 'ausbuchung' and e.source_id in (select id from write_offs where document_id = ${documentId}))
         or (e.source_type = 'freigabe' and e.source_id = ${documentId}))
       and (${vor}::date is null or e.date < ${vor}::date)`);
  return row ? { base: Number(row.base), tax: Number(row.tax), abziehbar: Number(row.abziehbar) } : NULL13B;
}

/** Was noch geparkt ist: gebucht minus allem schon Umgebuchten */
export async function rest13b(tx: Tx, documentId: string): Promise<Steuer13b> {
  return minus13b(await gesamt13b(tx, documentId), await bisher13b(tx, documentId));
}

/**
 * Anteil eines Ausgleichs auf diesen Beleg, der jetzt entsteht; null an oder nach dem Tag der Ausführung (dann ist alles
 * schon entstanden). `amount` mit dem Vorzeichen des Ausgleichs wie in `settledOn` (Zahlung auf eine Rechnung negativ),
 * `datum` der Tag seiner Buchung. Anders als bei der Vorsteuer aus #693 auch vor dem Rechnungsdatum: Die Steuer nach
 * § 13b entsteht mit der Zahlung, eine Rechnung braucht es dafür nicht. Und anders als dort zählt eine Kursdifferenz als
 * bezahlt (Entscheidung des Maintainers): Ist die Rechnung in ihrer Währung ganz bezahlt und der Rest in Euro ausgebucht,
 * ist das Entgelt voll vereinnahmt; „insoweit“ in § 13b Abs. 4 Satz 2 UStG bezieht sich auf das Entgelt, nicht auf den
 * Euro-Betrag der Zahlung.
 */
export async function steuer13bAnteil(tx: Tx, doc: { id: string; gross: number | null }, amount: number, datum: string): Promise<Steuer13b | null> {
  const ausfuehrung = await ausfuehrungMitFreigabe(tx, doc.id);
  if (ausfuehrung !== null && datum >= ausfuehrung) return null;
  // Ein Beleg nach § 13b ist nie negativ (Gutschriften parken nicht); erledigt ist, was vor der Ausführung gezahlt ist,
  // positiv. Ohne Tag der Ausführung zählt steuerlichAusgeglichen auch jede Kursdifferenz davor als erledigt
  const erledigt = -((await steuerlichAusgeglichen(tx, doc.id, null, ausfuehrung)) + amount);
  const ziel = anteil13b(await gesamt13b(tx, doc.id), doc.gross ?? 0, erledigt);
  return minus13b(ziel, await bisher13b(tx, doc.id, ausfuehrung));
}
