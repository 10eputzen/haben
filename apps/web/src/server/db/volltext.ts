import { type AnyColumn, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import { likePattern, unaccentIlike } from "../../lib/search.ts";
import { type FundArt, type Fundstelle, istVolltextSuche } from "../../lib/volltext.ts";

/*
 * Ausdrücke der Suche in Positionen und Texten (#2075). Schema und Suche nehmen dieselben, denn PostgreSQL nutzt einen
 * Ausdrucksindex nur, wenn die Abfrage genau den Ausdruck des Index vergleicht.
 */

/** LIKE-Muster für Positionen und Texte; null, wenn die Eingabe dort nicht sucht (`istVolltextSuche`) */
export const volltextMuster = (query: string) => (istVolltextSuche(query) ? likePattern(query) : null);

/** Text einer Position: Bezeichnung, Beschreibung und Artikelnummer in einem Trigramm-Index */
export const positionsText = (t: { description: AnyColumn; detail: AnyColumn; itemNumber: AnyColumn }) =>
  sql`${t.description} || ' ' || ${t.detail} || ' ' || ${t.itemNumber}`;

/** Freitexte eines Belegs in einem Trigramm-Index, etwa Einleitung und Hinweis */
export const freitexte = (...spalten: AnyColumn[]) => sql.join(spalten, sql` || ' ' || `);

/**
 * Wo ein Treffer passt, als JSON `{ art, text }` (`Fundstelle`): zuerst die erste passende Position aus `position`
 * (eine Abfrage mit einer Spalte, die schon so ein Objekt liefert), dann die Felder in ihrer Reihenfolge. Läuft nur für
 * die wenigen Zeilen, die die Suche zurückgibt.
 */
export function fundstelleSql(pattern: string, position: SQLWrapper, felder: readonly (readonly [FundArt, AnyColumn])[]): SQL<Fundstelle | null> {
  const teile = [
    sql`(${position})`,
    ...felder.map(([art, spalte]) => sql`case when ${unaccentIlike(spalte, pattern)} then json_build_object('art', ${art}::text, 'text', ${spalte}) end`),
  ];
  return sql<Fundstelle | null>`coalesce(${sql.join(teile, sql`, `)})`;
}

/**
 * Spalte mit der Fundstelle, nur wenn die kurzen Felder (Nummer, Kunde, Betrag …) nicht passen: Sonst wiederholte sie,
 * was der Treffer schon zeigt.
 */
export function fundstelleFeld(kurz: SQL | undefined, muster: string | null, fund: (pattern: string) => SQL<Fundstelle | null>): SQL<Fundstelle | null> {
  return muster === null || kurz === undefined ? sql<Fundstelle | null>`null` : sql<Fundstelle | null>`case when ${kurz} then null else ${fund(muster)} end`;
}

/** JSON einer Position als Fundstelle */
export const positionsFund = (t: { description: AnyColumn; detail: AnyColumn; itemNumber: AnyColumn }) =>
  sql`json_build_object('art', 'position', 'text', concat_ws(' · ', ${t.description}, nullif(${t.detail}, ''), nullif(${t.itemNumber}, '')))`;
