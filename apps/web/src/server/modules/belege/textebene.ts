import { and, desc, eq, notExists, sql } from "drizzle-orm";
import { withActor } from "../../db/actor.ts";
import { db, schema } from "../../db/index.ts";
import { loadFile } from "../../storage.ts";
import { type PdfVolltext, type PdfZuVolltext, pdfVolltext } from "./pdf-volltext.ts";

/*
 * Textebene der PDF-Belege für die Suche (#2160): beim Hochladen und für den Bestand im Nachlauf des Schedulers, je Lauf
 * ein Stapel, bis alles ausgelesen ist. Ausgelesen wird nur lokal mit pdftotext, nie über einen KI-Dienst.
 */

/** Herkunft in `file_texts.source` */
export const HERKUNFT_TEXTEBENE = "pdf-textebene";
const AKTEUR = "system:textebene";

/** Je Lauf höchstens so viele Belege und so lange; der nächste Lauf macht weiter */
const JE_LAUF = 500;
const DAUER_MS = 10 * 60 * 1000;

const ft = schema.fileTexts;
const d = schema.documents;

/**
 * Speichert die Textebene eines Belegs. Ein vorhandener Eintrag einer anderen Herkunft weicht nur, wenn die Textebene
 * Text hat: Text aus der Textebene geht vor, ein Scan ohne Text überschreibt nie, was eine andere Herkunft gefunden hat.
 */
export async function textebeneSpeichern(documentId: string, ergebnis: PdfVolltext): Promise<void> {
  try {
    await eintragen(documentId, ergebnis);
  } catch (error) {
    // Mehr verschiedene Wörter, als ein tsvector fasst (1 MB): Der Eintrag bleibt ohne Text, sonst hielte der Beleg jeden
    // Nachlauf an derselben Stelle an
    if ((error as { cause?: { code?: string } }).cause?.code !== "54000") throw error;
    await eintragen(documentId, { text: null, gekuerzt: true });
  }
}

async function eintragen(documentId: string, { text, gekuerzt }: PdfVolltext): Promise<void> {
  await withActor(AKTEUR, (tx) =>
    tx
      .insert(ft)
      .values({ documentId, source: HERKUNFT_TEXTEBENE, text, truncated: gekuerzt })
      .onConflictDoUpdate({
        target: ft.documentId,
        set: { source: HERKUNFT_TEXTEBENE, text, truncated: gekuerzt, updatedAt: new Date() },
        setWhere: sql`excluded.text is not null and ${ft.source} <> ${HERKUNFT_TEXTEBENE}`,
      }),
  );
}

/** Liest die Textebene eines PDF-Belegs aus und speichert sie; false, wenn pdftotext fehlt */
export async function textebeneAuslesen(documentId: string, pdf: Uint8Array, lesen: PdfZuVolltext = pdfVolltext): Promise<boolean> {
  const ergebnis = await lesen(pdf);
  if (ergebnis === "werkzeug-fehlt") return false;
  await textebeneSpeichern(documentId, ergebnis);
  return true;
}

/** Nach dem Hochladen: Fehler landen im Log und halten den Upload nie auf; der Nachlauf versucht es erneut */
export function textebeneNachUpload(documentId: string, pdf: Uint8Array): Promise<void> {
  return textebeneAuslesen(documentId, pdf).then(
    () => undefined,
    (error: unknown) => console.error("Textebene des Belegs", error),
  );
}

/** PDF-Belege ohne Eintrag, die neuesten zuerst */
function offene(limit: number) {
  return db
    .select({ id: d.id, sha256: d.sha256 })
    .from(d)
    .where(and(eq(d.mimeType, "application/pdf"), notExists(db.select({ id: ft.id }).from(ft).where(eq(ft.documentId, d.id)))))
    .orderBy(desc(d.uploadedAt), d.id)
    .limit(limit);
}

export interface TextebeneLauf {
  ausgelesen: number;
  /** Datei fehlt; das meldet die Vollprüfung der Dateien, der Beleg bleibt für den nächsten Lauf offen */
  ohneDatei: number;
  /** pdftotext fehlt, nichts ausgelesen */
  ohneWerkzeug: boolean;
}

/**
 * Nachlauf für den Bestand: höchstens `JE_LAUF` Belege oder `DAUER_MS`, danach im nächsten Lauf weiter. Wiederholbar:
 * Ein Beleg mit Eintrag, auch einem ohne Text, kommt nicht wieder dran. Fehlt eine Datei, bleibt der Beleg offen.
 */
export async function runDueTextebene(lesen: PdfZuVolltext = pdfVolltext, grenzen = { jeLauf: JE_LAUF, dauerMs: DAUER_MS }): Promise<TextebeneLauf> {
  const ende = Date.now() + grenzen.dauerMs;
  const lauf: TextebeneLauf = { ausgelesen: 0, ohneDatei: 0, ohneWerkzeug: false };
  // Einmal die Liste holen: Ein Beleg, dessen Datei fehlt, bleibt offen und käme sonst in derselben Runde wieder
  for (const { id, sha256 } of await offene(grenzen.jeLauf)) {
    if (Date.now() > ende) break;
    let pdf: Uint8Array;
    try {
      pdf = await loadFile(sha256);
    } catch {
      lauf.ohneDatei++;
      continue;
    }
    if (!(await textebeneAuslesen(id, pdf, lesen))) {
      lauf.ohneWerkzeug = true;
      break;
    }
    lauf.ausgelesen++;
  }
  return lauf;
}
