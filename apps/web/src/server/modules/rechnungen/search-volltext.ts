import { and, eq, ne } from "drizzle-orm";
import { inEinerVon, unaccentIlike } from "../../../lib/search.ts";
import { db, schema } from "../../db/index.ts";
import { freitexte, fundstelleSql, positionsFund, positionsText, volltextMuster } from "../../db/volltext.ts";

/*
 * Rechnungen und Angebote nach Positionen, Einleitung und Hinweis (#2075), für Schnellsuche und Listen. Jede Bedingung
 * vergleicht den Ausdruck ihres Trigramm-Index (db/volltext.ts) und liefert Ids, die die Suche mit `inEinerVon`
 * zusammennimmt.
 */

const invoices = schema.invoices;
const invoiceLines = schema.invoiceLines;
const quotes = schema.quotes;
const quoteLines = schema.quoteLines;

/** Ids der Rechnungen, deren Einleitung, Hinweis, Lieferscheinnummer oder Positionen passen */
export function invoiceTextIds(pattern: string) {
  return [
    db
      .select({ id: invoices.id })
      .from(invoices)
      .where(unaccentIlike(freitexte(invoices.intro, invoices.note, invoices.despatchAdviceReference), pattern)),
    db
      .select({ id: invoiceLines.invoiceId })
      .from(invoiceLines)
      .where(unaccentIlike(positionsText(invoiceLines), pattern)),
  ];
}

/** Wo eine Rechnung passt: erste passende Position, sonst Einleitung, Hinweis oder Lieferscheinnummer */
export function invoiceFundstelle(pattern: string) {
  const position = db
    .select({ fund: positionsFund(invoiceLines) })
    .from(invoiceLines)
    .where(and(eq(invoiceLines.invoiceId, invoices.id), unaccentIlike(positionsText(invoiceLines), pattern)))
    .orderBy(invoiceLines.position)
    .limit(1);
  return fundstelleSql(pattern, position, [
    ["einleitung", invoices.intro],
    ["hinweis", invoices.note],
    ["lieferschein", invoices.despatchAdviceReference],
  ]);
}

/** Ids der Angebote, deren Einleitung, Hinweis oder Positionen passen */
export function quoteTextIds(pattern: string) {
  return [
    db
      .select({ id: quotes.id })
      .from(quotes)
      .where(unaccentIlike(freitexte(quotes.intro, quotes.note), pattern)),
    db
      .select({ id: quoteLines.quoteId })
      .from(quoteLines)
      .where(unaccentIlike(positionsText(quoteLines), pattern)),
  ];
}

/** Wo ein Angebot passt: erste passende Position, sonst Einleitung oder Hinweis */
export function quoteFundstelle(pattern: string) {
  const position = db
    .select({ fund: positionsFund(quoteLines) })
    .from(quoteLines)
    .where(and(eq(quoteLines.quoteId, quotes.id), unaccentIlike(positionsText(quoteLines), pattern)))
    .orderBy(quoteLines.position)
    .limit(1);
  return fundstelleSql(pattern, position, [
    ["einleitung", quotes.intro],
    ["hinweis", quotes.note],
  ]);
}

/** Rechnungen, die nur über Positionen oder Texte passen, für die Rechnungsliste; Entwürfe nur mit `includeDrafts` */
export async function invoiceIdsByText(query: string, { includeDrafts }: { includeDrafts: boolean }): Promise<string[]> {
  const pattern = volltextMuster(query);
  if (pattern === null) return [];
  const rows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(includeDrafts ? undefined : ne(invoices.status, "draft"), inEinerVon(invoices.id, invoiceTextIds(pattern))));
  return rows.map((row) => row.id);
}

/** Angebote, die über Positionen oder Texte passen, für die Angebotsliste */
export async function quoteIdsByText(query: string): Promise<string[]> {
  const pattern = volltextMuster(query);
  if (pattern === null) return [];
  const rows = await db
    .select({ id: quotes.id })
    .from(quotes)
    .where(inEinerVon(quotes.id, quoteTextIds(pattern)));
  return rows.map((row) => row.id);
}
