import { type UmzugsErgebnis, UmzugsLesefehler, type UmzugsPlugin } from "@haben/import";
import { eq } from "drizzle-orm";
import { withActor } from "../../db/actor.ts";
import { db, schema } from "../../db/index.ts";
import { LEGACY_SOURCES, type LegacySource, type LexofficeImportProgress } from "../../db/schema.ts";
import { isUniqueViolation, UserError } from "../../errors.ts";
import { sha256Of } from "../../storage.ts";
import { loadCompany } from "../stammdaten/index.ts";
import { addArchiveFile, MAX_ARCHIVE_SIZE } from "./archive.ts";
import { progressMessage } from "./umzug-gemeinsam.ts";
import { finish, latestImportFor, refreshImportRuns, runningUploadsFor } from "./umzug-lauf.ts";

/*
 * Übernahme aus einem Umzugs-Plugin (#2824): Das Plugin liest die Datei und gibt Belege mit Zahlung zurück
 * (packages/import/src/umzug/vertrag.ts), hier landen sie für jedes Plugin gleich im Archiv: Lauf in lexoffice_imports,
 * Originaldatei mit Prüfsumme, je Beleg eine Zeile in lexoffice_vouchers. Ein zweiter Lauf überspringt, was schon da ist.
 */

export class UmzugsDateiFehler extends UserError {}

/** Die Kennung des Plugins ist die Quelle im Archiv; LEGACY_SOURCES liest drizzle-kit ohne Vite und bleibt deshalb eine Liste */
function quelleVon(plugin: UmzugsPlugin): LegacySource {
  if (!(LEGACY_SOURCES as readonly string[]).includes(plugin.id)) throw new Error(`Umzugs-Plugin „${plugin.id}“ fehlt in LEGACY_SOURCES`);
  return plugin.id as LegacySource;
}

/** Liest die Datei mit dem Plugin; ein Fehler in der Datei kommt als Meldung für den Nutzer */
export async function leseUmzugsdatei<V>(plugin: UmzugsPlugin<V>, bytes: Uint8Array, dateiname: string): Promise<UmzugsErgebnis<V>> {
  const company = await loadCompany();
  try {
    return await plugin.lies({ art: "datei", bytes, dateiname }, { kontenrahmen: company.kontenrahmen });
  } catch (error) {
    if (error instanceof UmzugsLesefehler) throw new UmzugsDateiFehler(error.message);
    throw error;
  }
}

async function archiviereOriginal(actor: string, bytes: Uint8Array, filename: string, year: number, note: string): Promise<void> {
  const sha256 = sha256Of(bytes);
  const [existing] = await db.select({ id: schema.archiveFiles.id }).from(schema.archiveFiles).where(eq(schema.archiveFiles.sha256, sha256));
  if (existing) return;
  await addArchiveFile(actor, { bytes, filename, kind: "sonstiges", year, note }, MAX_ARCHIVE_SIZE);
}

/** Speichert einen Beleg, wenn es ihn noch nicht gibt; true, wenn er neu ist */
async function speichereBeleg(actor: string, source: LegacySource, importId: string, item: UmzugsErgebnis["belege"][number]): Promise<boolean> {
  return withActor(actor, async (tx) => {
    const v = item.beleg;
    const [existing] = await tx
      .select({ id: schema.lexofficeVouchers.id })
      .from(schema.lexofficeVouchers)
      .where(eq(schema.lexofficeVouchers.lexofficeId, v.lexofficeId));
    if (existing) return false;
    await tx.insert(schema.lexofficeVouchers).values({
      lexofficeId: v.lexofficeId,
      source,
      importId,
      type: v.type,
      direction: v.direction,
      number: v.number,
      date: v.date,
      dueDate: v.dueDate,
      serviceFrom: v.serviceFrom,
      serviceTo: v.serviceTo,
      status: v.status,
      contactId: null,
      contactName: v.contactName,
      currency: v.currency,
      net: v.net,
      tax: v.tax,
      gross: v.gross,
      taxes: v.taxes,
      categories: v.categories.map((c) => ({ ...c, name: "" })),
      payment: item.zahlung,
      remark: v.remark,
      raw: item.roh,
    });
    return true;
  });
}

/** Liest die Datei und übernimmt ihre Belege ins Archiv; Ergebnis mit Vorschau und Zählern */
export async function uebernimmUmzugsdatei<V>(actor: string, plugin: UmzugsPlugin<V>, bytes: Uint8Array, filename: string) {
  const source = quelleVon(plugin);
  if ((await latestImportFor(source))?.status === "laeuft") throw new UmzugsDateiFehler(`Ein ${plugin.name}-Import läuft bereits.`);
  await refreshImportRuns();
  const ergebnis = await leseUmzugsdatei(plugin, bytes, filename);
  const progress: LexofficeImportProgress = {
    phase: "belege",
    contacts: 0,
    contactsLinked: 0,
    listed: ergebnis.belege.length,
    imported: 0,
    skipped: 0,
    files: 0,
    failed: [],
  };
  const [run] = await withActor(actor, (tx) =>
    tx.insert(schema.lexofficeImports).values({ source, progress }).returning({ id: schema.lexofficeImports.id }),
  ).catch((error: unknown) => {
    if (isUniqueViolation(error, "lexoffice_imports_one_running")) throw new UmzugsDateiFehler("Ein Abruf läuft bereits.");
    throw error;
  });
  const importId = run!.id;
  const running = runningUploadsFor(source);
  running.add(importId);
  try {
    await archiviereOriginal(actor, bytes, filename, ergebnis.jahre[0]!, ergebnis.originalNotiz);
    for (const item of ergebnis.belege) {
      if (await speichereBeleg(actor, source, importId, item)) progress.imported += 1;
      else progress.skipped += 1;
      if ((progress.imported + progress.skipped) % 20 === 0) {
        await db.update(schema.lexofficeImports).set({ progress, updatedAt: new Date() }).where(eq(schema.lexofficeImports.id, importId));
      }
    }
    await finish(importId, progress, "fertig", null);
    return { id: importId, vorschau: ergebnis.vorschau, imported: progress.imported, skipped: progress.skipped };
  } catch (error) {
    await finish(importId, progress, "fehler", progressMessage(error));
    throw error;
  } finally {
    running.delete(importId);
  }
}
