import { addArchiveFile, ArchiveError, type ArchiveKind, type ArchiveUploadResult } from "./archive.ts";
import { fastbillDatevResults, isFastbillDatevZip, uploadFastbillDatev } from "./fastbill-datev.ts";

/**
 * Eine Datei aus „Ins Archiv legen“ (Schritt 4 des Umzugs): Die ZIP aus dem DATEV-Skript für FastBill (#2027) packt Haben aus
 * und legt jeden Stapel darin ab; Art und Jahr aus dem Formular gelten dafür nicht. Jede andere Datei geht unverändert durch
 * addArchiveFile. Ein abgelehnter Upload kommt als Zeile mit `error` zurück und hält die übrigen Dateien nicht auf.
 */
export async function archiveUpload(
  actor: string,
  file: { bytes: Uint8Array; filename: string; kind: ArchiveKind; year: number | null; note: string },
): Promise<ArchiveUploadResult[]> {
  try {
    if (isFastbillDatevZip(file.bytes)) return fastbillDatevResults(file.filename, await uploadFastbillDatev(actor, file.bytes));
    const result = await addArchiveFile(actor, file);
    return [{ filename: file.filename, bookings: result.bookings, warnings: result.warnings }];
  } catch (error) {
    if (!(error instanceof ArchiveError)) throw error;
    return [{ filename: file.filename, error: error.message }];
  }
}
