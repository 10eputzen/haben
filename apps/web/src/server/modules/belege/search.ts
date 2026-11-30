import { parseDateSearch, parseEuroSearchRange } from "@haben/core";
import { and, desc, eq, isNotNull, or, sql } from "drizzle-orm";
import { amountIn, inEinerVon, likePattern, numberRank, unaccentIlike } from "../../../lib/search.ts";
import { fundstelleText } from "../../../lib/volltext.ts";
import { db, schema } from "../../db/index.ts";
import { firstHits, partsFor, runSearchParts, searchPart } from "../../db/search-parts.ts";
import { fundstelleFeld, fundstelleSql, volltextMuster } from "../../db/volltext.ts";
import { recurringDocumentsPart } from "./search-recurring.ts";

export type { RecurringDocumentHit } from "./search-recurring.ts";

export interface DocumentHit {
  id: string;
  supplierName: string;
  invoiceNumber: string;
  filename: string;
  documentDate: string | null;
  gross: number | null;
  currency: string;
  status: typeof schema.documents.$inferSelect.status;
  cancelled: boolean;
  cancelledOn: string | null;
  lockedAt: Date | null;
  uploadedAt: Date;
  extractionStatus: typeof schema.documents.$inferSelect.extractionStatus;
  /** Wo der Treffer passt, wenn nur über Positionsbeschreibung oder Notiz, etwa „Position: Farbe für Objekt Nord“ */
  fundstelle: string | null;
}

const d = schema.documents;
const splits = schema.documentSplits;

/** Ids der Belege nach Notiz und Positionsbeschreibung (#2075), jede Abfrage über ihren Trigramm-Index (schema.ts) */
function documentTextIds(pattern: string) {
  return [
    db.select({ id: d.id }).from(d).where(unaccentIlike(d.note, pattern)),
    db.select({ id: splits.documentId }).from(splits).where(unaccentIlike(splits.description, pattern)),
  ];
}

/** Wo ein Beleg passt: erste passende Position, sonst die Notiz */
function documentFundstelle(pattern: string) {
  const position = db
    .select({ fund: sql`json_build_object('art', 'position', 'text', ${splits.description})` })
    .from(splits)
    .where(and(eq(splits.documentId, d.id), unaccentIlike(splits.description, pattern)))
    .orderBy(splits.position)
    .limit(1);
  return fundstelleSql(pattern, position, [["notiz", d.note]]);
}

/** Belege, die über Positionsbeschreibung oder Notiz passen, für die Belegliste */
export async function documentIdsByText(query: string): Promise<string[]> {
  const pattern = volltextMuster(query);
  if (pattern === null) return [];
  const rows = await db
    .select({ id: d.id })
    .from(d)
    .where(inEinerVon(d.id, documentTextIds(pattern)));
  return rows.map((row) => row.id);
}

/**
 * Belege für die Befehlspalette (#617): Lieferant, Belegnummer, Dateiname und Betrag; ab drei Zeichen Text auch
 * Positionsbeschreibung und Notiz (#2075)
 */
function documentsPart(query: string | { id: string }, limit: number) {
  const pattern = typeof query === "string" ? likePattern(query) : "";
  const queryRange = typeof query === "string" ? parseEuroSearchRange(query) : null;
  const queryDate = typeof query === "string" ? parseDateSearch(query) : null;
  const muster = typeof query === "string" ? volltextMuster(query) : null;
  const kurz =
    typeof query === "string"
      ? or(
          unaccentIlike(d.supplierName, pattern),
          unaccentIlike(d.invoiceNumber, pattern),
          unaccentIlike(d.filename, pattern),
          ...(queryRange !== null ? [amountIn(d.gross, queryRange)] : []),
          ...(queryDate !== null ? [eq(d.documentDate, queryDate)] : []),
        )
      : undefined;
  return searchPart(
    {
      id: d.id,
      supplierName: d.supplierName,
      invoiceNumber: d.invoiceNumber,
      filename: d.filename,
      documentDate: d.documentDate,
      gross: d.gross,
      currency: d.currency,
      status: d.status,
      cancelled: isNotNull(schema.documentCancellations.documentId).mapWith(Boolean),
      extractionStatus: d.extractionStatus,
      cancelledOn: schema.documentCancellations.date,
      lockedAt: d.lockedAt,
      uploadedAt: d.uploadedAt,
      fundstelle: fundstelleFeld(kurz, muster, documentFundstelle),
    },
    (fields) =>
      db
        .select(fields)
        .from(d)
        .leftJoin(schema.documentCancellations, eq(schema.documentCancellations.documentId, d.id))
        .where(
          typeof query === "string"
            ? muster !== null
              ? inEinerVon(d.id, [db.select({ id: d.id }).from(d).where(kurz), ...documentTextIds(muster)])
              : kurz
            : eq(d.id, query.id),
        )
        .orderBy(...(typeof query === "string" ? [numberRank(d.invoiceNumber, query)] : []), desc(d.documentDate), desc(d.uploadedAt))
        .limit(limit + 1),
    (rows): { hits: DocumentHit[]; more: boolean } =>
      firstHits(
        rows.map(({ fundstelle, ...row }) => ({ ...row, fundstelle: fundstelle && typeof query === "string" ? fundstelleText(fundstelle, query) : null })),
        limit,
      ),
  );
}

/** Teile der gemeinsamen Abfrage der Belege, nur die gefragten Gruppen; eigene Funktion, damit ein Test ihren Plan prüft */
export function belegeSearchParts(query: string, groups: readonly string[], limit = 5) {
  return partsFor(groups, {
    documents: () => documentsPart(query, limit),
    recurringDocuments: () => recurringDocumentsPart(query, limit),
  });
}

/** Belege und Dauerbelege für die Befehlspalette in einer Abfrage, nur die gefragten Gruppen */
export function searchBelege(query: string, groups: readonly string[], limit = 5) {
  return runSearchParts(belegeSearchParts(query, groups, limit));
}

/** Ein Beleg für „Zuletzt angesehen“ in der Befehlspalette */
export async function searchDocuments(query: { id: string }, limit = 1): Promise<{ hits: DocumentHit[]; more: boolean }> {
  return (await runSearchParts({ documents: documentsPart(query, limit) })).documents;
}
