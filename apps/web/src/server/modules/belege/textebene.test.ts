import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { textPdf } from "./test-text-pdf.ts";

/** Textebene der PDF-Belege in `file_texts` (#2160): beim Hochladen, im Nachlauf und neben anderen Herkünften */
describe.skipIf(!testDatabaseUrl)("Textebene der PDF-Belege (Postgres)", () => {
  let sql: postgres.Sql;
  let textebene: typeof import("./textebene.ts");
  let belege: typeof import("./index.ts");
  let storage: typeof import("../../storage.ts");

  const text = (wort: string) => `${wort}: Wartung der Heizungsanlage im Objekt Nordflügel laut Auftrag vom Oktober.`;
  const gelesen = (inhalt: string | null) => async () => ({ text: inhalt, gekuerzt: false });

  beforeAll(async () => {
    sql = await setupTestDb();
    textebene = await import("./textebene.ts");
    belege = await import("./index.ts");
    storage = await import("../../storage.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate file_texts, document_splits, document_amounts, documents, audit_log, audit_chain, company cascade`;
    await sql`insert into company (id, name) values (1, 'Testfirma')`;
  });

  /** Beleg mit Datei im Speicher, ohne Auslesung */
  async function beleg(pdf: Uint8Array, mimeType = "application/pdf") {
    const sha256 = await storage.storeFile(pdf);
    const [row] =
      await sql`insert into documents (supplier_name, filename, mime_type, size, sha256) values ('', 'beleg.pdf', ${mimeType}, ${pdf.byteLength}, ${sha256}) returning id`;
    return row!.id as string;
  }
  const eintraege = () => sql`select document_id, source, text, truncated from file_texts order by text nulls last`;

  it("liest die Textebene beim Hochladen aus, mit Akteur im Audit-Log", async () => {
    const { id } = await belege.uploadDocument("test-user", { bytes: textPdf([text("Hausmeisterdienst Lindenhof")]), filename: "hausmeister.pdf" });
    expect(await eintraege()).toEqual([{ document_id: id, source: "pdf-textebene", text: text("Hausmeisterdienst Lindenhof"), truncated: false }]);
    const [audit] = await sql`select actor, action from audit_log where table_name = 'file_texts'`;
    expect(audit).toEqual({ actor: "system:textebene", action: "INSERT" });
  });

  it("füllt im Nachlauf vorhandene PDF-Belege, ein Scan bekommt einen Eintrag ohne Text, ein Foto keinen", async () => {
    const mitText = await beleg(textPdf([text("Erster")]));
    const scan = await beleg(textPdf(["", ""]));
    await beleg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), "image/jpeg");

    expect(await textebene.runDueTextebene()).toEqual({ ausgelesen: 2, ohneDatei: 0, ohneWerkzeug: false });
    expect(await eintraege()).toEqual([
      { document_id: mitText, source: "pdf-textebene", text: text("Erster"), truncated: false },
      { document_id: scan, source: "pdf-textebene", text: null, truncated: false },
    ]);

    // Wiederholbar: Was einen Eintrag hat, auch ohne Text, kommt nicht wieder dran
    expect(await textebene.runDueTextebene()).toEqual({ ausgelesen: 0, ohneDatei: 0, ohneWerkzeug: false });
    expect(await eintraege()).toHaveLength(2);
  });

  it("macht je Lauf höchstens einen Stapel und den Rest im nächsten", async () => {
    for (const wort of ["Eins", "Zwei", "Drei"]) await beleg(textPdf([text(wort)]));
    expect(await textebene.runDueTextebene(undefined, { jeLauf: 2, dauerMs: 60_000 })).toMatchObject({ ausgelesen: 2 });
    expect(await textebene.runDueTextebene(undefined, { jeLauf: 2, dauerMs: 60_000 })).toMatchObject({ ausgelesen: 1 });
    expect(await eintraege()).toHaveLength(3);
  });

  it("liest die neuesten Belege zuerst und hört nach der Zeitgrenze auf", async () => {
    const alt = await beleg(textPdf([text("Alt")]));
    const neu = await beleg(textPdf([text("Neu")]));
    const mitte = await beleg(textPdf([text("Mitte")]));
    await sql`update documents set uploaded_at = case id when ${alt} then timestamptz '2026-01-05' when ${mitte} then timestamptz '2026-06-05' else timestamptz '2026-11-05' end`;
    expect(await textebene.runDueTextebene(gelesen(text("Gelesen")), { jeLauf: 2, dauerMs: 60_000 })).toMatchObject({ ausgelesen: 2 });
    expect((await eintraege()).map((eintrag) => eintrag.document_id).sort()).toEqual([neu, mitte].sort());

    await beleg(textPdf([text("Noch einer")]));
    const langsam = async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return { text: text("Langsam"), gekuerzt: false };
    };
    expect(await textebene.runDueTextebene(langsam, { jeLauf: 10, dauerMs: 500 })).toMatchObject({ ausgelesen: 1 });
    expect(await eintraege()).toHaveLength(3);
  });

  it("lässt ohne pdftotext alles offen und einen Beleg ohne Datei für den nächsten Lauf", async () => {
    await beleg(textPdf([text("Offen")]));
    expect(await textebene.runDueTextebene(async () => "werkzeug-fehlt")).toEqual({ ausgelesen: 0, ohneDatei: 0, ohneWerkzeug: true });
    await sql`insert into documents (supplier_name, filename, mime_type, size, sha256) values ('', 'weg.pdf', 'application/pdf', 1, ${"0".repeat(64)})`;
    expect(await textebene.runDueTextebene()).toEqual({ ausgelesen: 1, ohneDatei: 1, ohneWerkzeug: false });
    expect(await eintraege()).toHaveLength(1);
  });

  it("Text aus der Textebene geht einer anderen Herkunft vor, ein Scan überschreibt sie nie", async () => {
    // Eine spätere Herkunft wie die KI-Auslesung braucht keine Migration: nur ein anderer Wert in source
    const ki = await beleg(textPdf([text("KI")]));
    const scan = await beleg(textPdf([text("Scan")]));
    await sql`insert into file_texts (document_id, source, text) values (${ki}, 'ki-auslesung', 'Text der KI'), (${scan}, 'ki-auslesung', 'Text der KI')`;

    await textebene.textebeneAuslesen(ki, new Uint8Array(), gelesen(text("Textebene")));
    await textebene.textebeneAuslesen(scan, new Uint8Array(), gelesen(null));
    expect(await eintraege()).toEqual([
      { document_id: scan, source: "ki-auslesung", text: "Text der KI", truncated: false },
      { document_id: ki, source: "pdf-textebene", text: text("Textebene"), truncated: false },
    ]);
  });

  it("ein Eintrag ohne Text darf später von einer anderen Herkunft gefüllt werden", async () => {
    const scan = await beleg(textPdf(["", ""]));
    await textebene.runDueTextebene();
    await sql`update file_texts set source = 'ki-auslesung', text = 'Text der KI' where document_id = ${scan}`;
    await textebene.runDueTextebene();
    expect(await eintraege()).toEqual([{ document_id: scan, source: "ki-auslesung", text: "Text der KI", truncated: false }]);
  });

  it("hält den Nachlauf nicht an, wenn die Wörter eines Texts nicht in den Index passen", async () => {
    // Ein tsvector darf höchstens 1 MB groß sein; 30.000 verschiedene Wörter liegen unter MAX_BYTES Text, aber darüber
    const { createHash } = await import("node:crypto");
    const woerter = Array.from({ length: 30_000 }, (_, i) => createHash("md5").update(String(i)).digest("hex")).join(" ");
    const zuViel = await beleg(textPdf([text("Zu viel")]));
    const danach = await beleg(textPdf([text("Danach")]));
    const lesen = async (pdf: Uint8Array) => (pdf.byteLength > 0 ? { text: woerter, gekuerzt: false } : { text: null, gekuerzt: false });
    await textebene.textebeneAuslesen(zuViel, new Uint8Array(1), lesen);
    await textebene.textebeneAuslesen(danach, new Uint8Array(), lesen);
    expect(await eintraege()).toEqual([
      { document_id: zuViel, source: "pdf-textebene", text: null, truncated: true },
      { document_id: danach, source: "pdf-textebene", text: null, truncated: false },
    ]);
  });

  it("löscht den Text mit dem Beleg; genau eine Quelle ist Pflicht", async () => {
    const id = await beleg(textPdf([text("Weg")]));
    await textebene.runDueTextebene();
    await belege.deleteDocument("test-user", id);
    expect(await eintraege()).toEqual([]);
    await expect(sql`insert into file_texts (source, text) values ('pdf-textebene', 'ohne Quelle')`).rejects.toThrow(/file_texts_eine_quelle/);
  });
});
