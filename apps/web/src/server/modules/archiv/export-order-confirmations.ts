import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { csv, type CsvValue, money } from "./csv.ts";
import { safeName, uniquePath } from "./export-paths.ts";
import type { ArchiveFile } from "./export-zip.ts";

export async function* orderConfirmationFiles(year: number, problems: string[]): AsyncGenerator<ArchiveFile> {
  const table = schema.orderConfirmations;
  const confirmations = await db
    .select({ id: table.id, number: table.number, issueDate: table.issueDate, document: table.document })
    .from(table)
    .where(eq(table.numberYear, year))
    .orderBy(asc(table.issueDate), asc(table.numberCounter));
  if (!confirmations.length) return;

  const paths = new Set<string>();
  const rows: CsvValue[][] = [];
  const folder = "auftragsbestaetigungen";
  for (const { id, number, issueDate, document } of confirmations) {
    const [file] = await db.select({ pdf: table.pdf }).from(table).where(eq(table.id, id));
    const path = file ? uniquePath(paths, `${folder}/${safeName(number, 60)}.pdf`) : "";
    if (file) yield { path, content: file.pdf, compress: false };
    else problems.push(`Auftragsbestätigung ${number}: PDF fehlt.`);
    const { buyer, quoteReference, totals } = document;
    rows.push([
      number,
      issueDate,
      buyer.name,
      quoteReference?.number,
      money(totals.net),
      money(totals.tax),
      money(totals.gross),
      file ? createHash("sha256").update(file.pdf).digest("hex") : null,
      path.slice(folder.length + 1),
      id,
    ]);
  }
  yield {
    path: `${folder}/${folder}.csv`,
    content: csv(["Nummer", "Datum", "Kunde", "Angebot", "Netto", "USt", "Brutto", "SHA-256 PDF", "Datei PDF", "ID"], rows),
    compress: true,
  };
}
