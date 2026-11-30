import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { textPdf } from "../modules/belege/test-text-pdf.ts";
import { leeren, setupTestDb, testDatabaseUrl } from "../test-db.ts";

/** Text der PDFs im Umzugsarchiv und übernommener Rechnungen (#2160): Schnellsuche, Listen und Index */
describe.skipIf(!testDatabaseUrl)("Suche im Text der PDFs aus dem Umzug (Postgres)", () => {
  let search: typeof import("./search-query.ts");
  let archiv: typeof import("../modules/archiv/index.ts");
  let invoices: typeof import("../modules/rechnungen/index.ts");
  let storage: typeof import("../storage.ts");
  let sql: postgres.Sql;
  let importId: string;
  const actor = "test-user";
  const vorspann = "Abrechnung der Nebenkosten für das Jahr 2024, Seite 1 von 3, Positionen laut Vertrag und Übergabeprotokoll. ";

  beforeAll(async () => {
    sql = await setupTestDb();
    search = await import("./search-query.ts");
    archiv = await import("../modules/archiv/index.ts");
    invoices = await import("../modules/rechnungen/index.ts");
    storage = await import("../storage.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate file_texts, allocations, journal_lines, journal_entries, invoice_lines, invoices, lexoffice_voucher_files,
      lexoffice_vouchers, legacy_order_files, legacy_order_documents, lexoffice_imports, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban, versteuerung, kontenrahmen)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '+49 941 1', '198/113/10010',
              'DE123456789', 'BY', 'DE89370400440532013000', 'ist', 'SKR03')`;
    const [imp] = await sql`insert into lexoffice_imports (source, status, progress) values ('lexoffice', 'fertig', '{"phase":"fertig"}') returning id`;
    importId = imp!.id as string;
  });

  /**
   * Archivbeleg mit PDFs im Speicher, in dieser Reihenfolge angelegt (ohne `dateien` ein Original-PDF mit `text`); die
   * Textebene steht direkt in file_texts, ausgelesen wird in textebene.test.ts
   */
  async function archivbeleg(values: {
    number: string;
    type?: string;
    direction?: string;
    status?: string;
    date?: string;
    text?: string | null;
    dateien?: { role: "pdf" | "anhang"; text: string | null }[];
  }) {
    const [voucher] = await sql`insert into lexoffice_vouchers (lexoffice_id, source, import_id, type, direction, number, date, due_date, status,
        contact_name, net, tax, gross, taxes, categories, payment, raw)
      values (${crypto.randomUUID()}, 'lexoffice', ${importId}, ${values.type ?? "purchaseinvoice"}, ${values.direction ?? "ausgabe"}, ${values.number},
        ${values.date ?? "2024-06-01"}, ${values.date ?? "2024-06-01"}, ${values.status ?? "paid"}, 'Altkunde GmbH', 10000, 1900, 11900,
        ${JSON.stringify([{ rate: 1900, net: 10000, tax: 1900 }])}::jsonb, '[]'::jsonb,
        ${values.status === "open" ? JSON.stringify({ status: "openRevenue", openAmount: 11900, paidDate: null, items: [] }) : null}::jsonb,
        ${JSON.stringify({ address: { name: "Altkunde GmbH" } })}::jsonb)
      returning id`;
    for (const [i, datei] of (values.dateien ?? [{ role: "pdf", text: values.text ?? null }]).entries()) {
      const pdf = textPdf([datei.text ?? ""]);
      const sha256 = await storage.storeFile(pdf);
      const [file] = await sql`insert into lexoffice_voucher_files (voucher_id, role, filename, mime_type, sha256, size, created_at)
        values (${voucher!.id}, ${datei.role}, ${`${values.number}-${i}.pdf`}, 'application/pdf', ${sha256}, ${pdf.byteLength}, now() + ${`${i} seconds`}::interval)
        returning id`;
      await sql`insert into file_texts (lexoffice_voucher_file_id, source, text) values (${file!.id}, 'pdf-textebene', ${datei.text})`;
    }
    return voucher!.id as string;
  }

  async function auftrag(number: string, text: string) {
    const [order] = await sql`insert into legacy_order_documents (external_id, import_id, kind, number, date, status, contact_name, currency, raw)
      values (${crypto.randomUUID()}, ${importId}, 'AN', ${number}, '2024-05-01', '200', 'Altkunde GmbH', 'EUR', '{}') returning id`;
    const [file] = await sql`insert into legacy_order_files (order_id, filename, mime_type, sha256, size, origin)
      values (${order!.id}, ${`${number}.pdf`}, 'application/pdf', ${"a".repeat(64)}, 1, 'sevdesk') returning id`;
    await sql`insert into file_texts (legacy_order_file_id, source, text) values (${file!.id}, 'pdf-textebene', ${text})`;
    return order!.id as string;
  }

  it("findet Archivbelege und Aufträge über den Text ihrer PDFs und zeigt die Stelle, nur bei eingeschalteter Archivsuche", async () => {
    const beleg = await archivbeleg({ number: "ER-2024-7", text: `${vorspann}Hausmeisterdienst Lindenhof GmbH, Gartenpflege und Winterdienst.` });
    await archivbeleg({ number: "ER-2024-8", text: null });
    const angebot = await auftrag("AN-2024-3", "Angebot: Hausmeisterdienst Lindenhof für das Objekt am See");

    const treffer = await search.runCommandPaletteSearch("Lindenhof Hausmeister", "inhaber");
    expect(treffer.archive.hits.map((hit) => [hit.target, hit.id, hit.fundstelle])).toEqual([
      ["beleg", beleg, "PDF: … Hausmeisterdienst Lindenhof GmbH, Gartenpflege und Winterdienst."],
      ["auftrag", angebot, "PDF: Angebot: Hausmeisterdienst Lindenhof für das Objekt am See"],
    ]);
    // Passt die Nummer, wiederholt der Treffer keine Fundstelle; mitten im Wort und unter drei Zeichen sucht das PDF nicht
    expect((await search.runCommandPaletteSearch("ER-2024-7", "inhaber")).archive.hits.map((hit) => [hit.id, hit.fundstelle])).toEqual([[beleg, null]]);
    expect((await search.runCommandPaletteSearch("meisterdienst", "inhaber")).archive.hits).toEqual([]);
    expect((await search.runCommandPaletteSearch("Ga", "inhaber")).archive.hits).toEqual([]);

    // Die Steuerberatung sieht das Umzugsarchiv nicht; ausgeschaltet findet es niemand
    expect((await search.runCommandPaletteSearch("Lindenhof", "steuerberatung")).archive.hits).toEqual([]);
    await sql`update company set archive_search = false where id = 1`;
    expect((await search.runCommandPaletteSearch("Lindenhof", "inhaber")).archive.hits).toEqual([]);
  });

  it("findet in den Listen des Archivs über den Text der PDFs", async () => {
    const beleg = await archivbeleg({ number: "ER-2024-7", text: "Hausmeisterdienst Lindenhof GmbH, Gartenpflege und Winterdienst." });
    await archivbeleg({ number: "ER-2024-8", text: "Bürobedarf Schmidt KG" });
    const angebot = await auftrag("AN-2024-3", "Angebot: Winterdienst für das Objekt Lindenhof");

    const belege = await archiv.listLegacyVouchers({ year: 2024, direction: "alle", search: "winterdienst garten", ohneDatei: false });
    expect(belege.map((row) => row.id)).toEqual([beleg]);
    const auftraege = await archiv.listOrderDocuments({ year: 2024, search: "Lindenhof winter" });
    expect(auftraege.map((row) => row.id)).toEqual([angebot]);
    // Nummer und Kontakt finden weiter wie bisher
    expect(await archiv.listLegacyVouchers({ year: 2024, direction: "alle", search: "ER-2024-8", ohneDatei: false })).toHaveLength(1);
  });

  it("findet eine aus Lexoffice übernommene Rechnung über ihr Original-PDF, auch für die Steuerberatung und in der Liste", async () => {
    const text = `${vorspann}Wartung der Heizungsanlage im Objekt Nordflügel laut Auftrag.`;
    const voucher = await archivbeleg({ number: "RE-2024-19", type: "invoice", direction: "einnahme", status: "open", date: "2026-09-20", text });
    const { id } = await archiv.takeOverLegacyItem(actor, voucher);

    for (const rolle of ["inhaber", "steuerberatung"] as const) {
      const treffer = await search.runCommandPaletteSearch("Heizungsanlage Nordflugel", rolle);
      expect({ rolle, hits: treffer.invoices.hits.map((hit) => [hit.id, hit.fundstelle]) }).toEqual({
        rolle,
        hits: [[id, "PDF: … Wartung der Heizungsanlage im Objekt Nordflügel laut Auftrag."]],
      });
    }
    expect(await invoices.invoiceIdsByText("heizungsanlage", { includeDrafts: false })).toEqual([id]);
  });

  const rechnungMitAnhang = (dateien: { role: "pdf" | "anhang"; text: string }[]) =>
    archivbeleg({ number: "RE-2024-19", type: "invoice", direction: "einnahme", status: "open", date: "2026-09-20", dateien });

  it("findet eine übernommene Rechnung nur über ihr Original-PDF, nicht über einen Anhang aus dem Archiv", async () => {
    const voucher = await rechnungMitAnhang([
      { role: "pdf", text: "Rechnung RE-2024-19: Wartung der Heizungsanlage im Objekt Nord." },
      { role: "anhang", text: "Interne Kalkulation Projekt Kranich, Marge 42 Prozent, nicht an den Kunden." },
    ]);
    const { id } = await archiv.takeOverLegacyItem(actor, voucher);

    expect((await search.runCommandPaletteSearch("Heizungsanlage", "steuerberatung")).invoices.hits.map((hit) => hit.id)).toEqual([id]);
    // Den Anhang sieht nur, wer das Umzugsarchiv sieht
    expect((await search.runCommandPaletteSearch("Kalkulation Kranich", "steuerberatung")).invoices.hits).toEqual([]);
    expect(await invoices.invoiceIdsByText("Kranich", { includeDrafts: false })).toEqual([]);
  });

  it("zeigt als Fundstelle das Original-PDF, auch wenn ein früher angelegter Anhang ebenfalls passt", async () => {
    const voucher = await rechnungMitAnhang([
      { role: "anhang", text: "Stundenzettel Heizungsanlage Objekt Nord, Monteur Huber." },
      { role: "pdf", text: "Rechnung RE-2024-19: Wartung der Heizungsanlage im Objekt Nord." },
    ]);
    const { id } = await archiv.takeOverLegacyItem(actor, voucher);
    expect((await search.runCommandPaletteSearch("Heizungsanlage", "inhaber")).invoices.hits.map((hit) => [hit.id, hit.fundstelle])).toEqual([
      [id, "PDF: … RE-2024-19: Wartung der Heizungsanlage im Objekt Nord."],
    ]);
  });

  type Knoten = { "Node Type": string; "Relation Name"?: string; "Index Name"?: string; Filter?: string; Plans?: Knoten[] };
  const knoten = (k: Knoten): Knoten[] => [k, ...(k.Plans ?? []).flatMap(knoten)];

  it("nutzt bei 20.000 Archivbelegen mit PDF-Text die Indizes", async () => {
    await sql.begin(async (tx) => {
      await tx`insert into lexoffice_vouchers (id, lexoffice_id, source, import_id, type, direction, number, date, status, contact_name, net, tax, gross, taxes, categories, raw)
        select md5('v' || i)::uuid, 'lex-' || i, 'lexoffice', ${importId}, 'purchaseinvoice', 'ausgabe', 'ER-' || i, date '2020-01-01' + (i % 2000), 'paid',
          'Lieferant ' || (i % 500), 1000, 190, 1190, '[]', '[]', '{}'
        from generate_series(1, 20000) i`;
      await tx`insert into lexoffice_voucher_files (id, voucher_id, role, filename, mime_type, sha256, size)
        select md5('f' || i)::uuid, md5('v' || i)::uuid, 'pdf', 'er-' || i || '.pdf', 'application/pdf', md5(i::text), 1 from generate_series(1, 20000) i`;
      await tx`insert into file_texts (lexoffice_voucher_file_id, source, text)
        select md5('f' || i)::uuid, 'pdf-textebene', 'Rechnung Nr. ' || i || ' ' || repeat('Leistung ' || md5(i::text) || ' ', 20) from generate_series(1, 20000) i`;
    });
    for (const tabelle of ["lexoffice_vouchers", "lexoffice_voucher_files", "file_texts"]) await sql.unsafe(`vacuum analyze ${tabelle}`);

    const { searchPartsQuery } = await import("../db/search-parts.ts");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    const query = new PgDialect().sqlToQuery(searchPartsQuery(archiv.archivSearchParts("Objekt Nord")));
    const [row] = await sql.unsafe(`explain (format json) ${query.sql}`, query.params as never[]);
    const alle = knoten((row as unknown as { "QUERY PLAN": { Plan: Knoten }[] })["QUERY PLAN"][0]!.Plan);
    expect(alle.map((k) => k["Index Name"]).filter(Boolean)).toEqual(expect.arrayContaining(["file_texts_text_tsv_idx"]));
    const seqScans = alle
      .filter((k) => k["Node Type"] === "Seq Scan" && ["lexoffice_vouchers", "file_texts"].includes(k["Relation Name"] ?? "") && k.Filter !== undefined)
      .map((k) => k["Relation Name"]);
    expect(seqScans).toEqual([]);
  }, 120_000);
});
