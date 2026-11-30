import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../test-db.ts";
import { kleinunternehmerStand } from "../modules/auswertungen/test-umsatz-stand.ts";

/** Suche in Positionen und Texten (#2075): Schnellsuche, Listen und Indizes */
describe.skipIf(!testDatabaseUrl)("Suche in Positionen und Texten (Postgres)", () => {
  let search: typeof import("./search-query.ts");
  let invoices: typeof import("../modules/rechnungen/index.ts");
  let quotes: typeof import("../modules/rechnungen/quotes.ts");
  let belege: typeof import("../modules/belege/index.ts");
  let sql: postgres.Sql;
  const actor = "test-user";
  let kundeId: string;

  beforeAll(async () => {
    sql = await setupTestDb();
    search = await import("./search-query.ts");
    invoices = await import("../modules/rechnungen/index.ts");
    quotes = await import("../modules/rechnungen/quotes.ts");
    belege = await import("../modules/belege/index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  const entwurf = (issueDate: string, lines: { description: string; detail?: string; itemNumber?: string; unitPrice?: number }[], extra = {}) =>
    invoices.createDraft(actor, {
      contactId: kundeId,
      issueDate,
      serviceFrom: null,
      serviceTo: null,
      paymentTermDays: 14,
      format: "zugferd",
      note: "",
      lines: lines.map(({ unitPrice = 10000, ...line }) => ({ quantity: 1000, unit: "Std.", unitPrice, taxRate: 1900, ...line })),
      ...extra,
    });

  beforeEach(async () => {
    await leeren(
      sql,
    )`truncate mail_log, quote_lines, quotes, quote_number_counters, document_splits, document_amounts, documents, journal_lines, journal_entries,
      invoice_lines, invoices, invoice_number_counters, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, ust_id, bundesland, iban, bic, bank, payment_term_days)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'DE123456789', 'BY',
              'DE89370400440532013000', 'COBADEFFXXX', 'Commerzbank', 21)`;
    const { createContact } = await import("../modules/stammdaten/contacts.ts");
    const kunde = await createContact(actor, {
      kundennummer: "K-1001",
      name: "Hausverwaltung Seeblick GmbH",
      strasse: "Uferweg 4",
      plz: "93049",
      ort: "Regensburg",
      land: "DE",
      email: "info@seeblick.example",
      ustId: "",
      iban: "",
      leitwegId: "",
      defaultFormat: "zugferd",
    });
    kundeId = kunde.id;
  });

  it("findet Rechnungen nur über eine Position, auch ohne Umlaut, und zeigt die Stelle; Entwürfe nicht für die Steuerberatung", async () => {
    const fest = await entwurf("2026-11-02", [{ description: "Anfahrt" }, { description: "Wartung Heizung", detail: "Objekt *Nordflügel*, 3. OG" }]);
    await invoices.finalizeInvoice(actor, fest.id, kleinunternehmerStand);
    await entwurf("2026-11-03", [{ description: "Wartung Lüftung Objekt Nordflügel" }]);

    const inhaber = await search.runCommandPaletteSearch("Nordflugel", "inhaber");
    expect(inhaber.invoices.hits.map((hit) => [hit.status, hit.fundstelle])).toEqual([
      ["draft", "Position: Wartung Lüftung Objekt Nordflügel"],
      ["final", "Position: Wartung Heizung · Objekt Nordflügel, 3. OG"],
    ]);

    const steuerberatung = await search.runCommandPaletteSearch("Nordflügel", "steuerberatung");
    expect(steuerberatung.invoices.hits.map((hit) => hit.status)).toEqual(["final"]);
  });

  it("findet Rechnungen über Einleitung, Hinweis, Lieferscheinnummer und Artikelnummer", async () => {
    await entwurf("2026-11-01", [{ description: "Beratung" }], { intro: "Für das Objekt Nord berechnen wir:" });
    await entwurf("2026-11-02", [{ description: "Beratung" }], { note: "Zahlbar ohne Abzug. Bezug: Objekt Süd" });
    await entwurf("2026-11-03", [{ description: "Beratung" }], { despatchAdviceReference: "LS-4471" });
    await entwurf("2026-11-04", [{ description: "Kabel", itemNumber: "ART-9081" }]);

    const fund = async (query: string) => (await search.runCommandPaletteSearch(query, "inhaber")).invoices.hits.map((hit) => hit.fundstelle);
    expect(await fund("objekt nord")).toEqual(["Einleitung: Für das Objekt Nord berechnen wir:"]);
    expect(await fund("Objekt Süd")).toEqual(["Hinweis: Zahlbar ohne Abzug. Bezug: Objekt Süd"]);
    expect(await fund("LS-4471")).toEqual(["Lieferscheinnummer: LS-4471"]);
    expect(await fund("ART-9081")).toEqual(["Position: Kabel · ART-9081"]);
  });

  it("zeigt keine Fundstelle, wenn Kunde oder Nummer schon passen", async () => {
    await entwurf("2026-11-02", [{ description: "Seeblick Treppenhaus" }]);
    const res = await search.runCommandPaletteSearch("Seeblick", "inhaber");
    expect(res.invoices.hits.map((hit) => hit.fundstelle)).toEqual([null]);
  });

  it("sucht unter drei Zeichen, bei Beträgen und Daten nicht in Positionen", async () => {
    await entwurf("2026-11-02", [{ description: "Rabatt laut Angebot 19,99 vom 05.10.2026 für Nf" }]);
    for (const query of ["Nf", "19,99", "05.10.2026"]) {
      const res = await search.runCommandPaletteSearch(query, "inhaber");
      expect(res.invoices.hits, query).toEqual([]);
    }
  });

  it("findet Angebote über Position, Einleitung und Hinweis", async () => {
    const angebot = (intro: string, note: string, description: string, issueDate: string) =>
      quotes.createQuoteDraft(actor, {
        contactId: kundeId,
        issueDate,
        validUntil: "2026-12-31",
        serviceFrom: null,
        serviceTo: null,
        intro,
        note,
        lines: [{ description, quantity: 1000, unit: "Std.", unitPrice: 9500, taxRate: 1900 }],
      } as Parameters<typeof quotes.createQuoteDraft>[1]);
    await angebot("Gern bieten wir die Sanierung im Objekt Nordflügel an.", "", "Malerarbeiten", "2026-11-01");
    await angebot("", "Gilt für das Objekt Nord.", "Malerarbeiten", "2026-11-02");
    await angebot("", "", "Gerüst Objekt Nord", "2026-11-03");

    const res = await search.runCommandPaletteSearch("Objekt Nord", "inhaber");
    expect(res.quotes.hits.map((hit) => hit.fundstelle)).toEqual([
      "Position: Gerüst Objekt Nord",
      "Hinweis: Gilt für das Objekt Nord.",
      "Einleitung: Gern bieten wir die Sanierung im Objekt Nordflügel an.",
    ]);
    expect(await invoices.quoteIdsByText("objekt nordflugel")).toHaveLength(1);
  });

  it("findet Belege über Positionsbeschreibung und Notiz, in Schnellsuche und Belegliste", async () => {
    const [mitPosition] = await sql`insert into documents (supplier_name, invoice_number, filename, mime_type, size, sha256, document_date, gross, currency)
      values ('Baumarkt Süd KG', 'BM-1', 'baumarkt.pdf', 'application/pdf', 1, 'a1', '2026-11-12', 11900, 'EUR') returning id`;
    await sql`insert into document_splits (document_id, position, description, tax_rate, net, tax)
      values (${mitPosition!.id}, 1, 'Schrauben', 1900, 5000, 950), (${mitPosition!.id}, 2, 'Farbe für Objekt Nordflügel', 1900, 5000, 950)`;
    const [mitNotiz] = await sql`insert into documents (supplier_name, invoice_number, filename, mime_type, size, sha256, document_date, gross, currency, note)
      values ('Tankstelle', 'T-2', 'tank.pdf', 'application/pdf', 1, 'a2', '2026-11-11', 6000, 'EUR', 'Fahrt zum Objekt Nord') returning id`;
    // Ein Scan ohne Positionen und Notiz macht keinen Fehler
    await sql`insert into documents (supplier_name, filename, mime_type, size, sha256) values ('', 'scan.jpg', 'image/jpeg', 1, 'a3')`;

    const res = await search.runCommandPaletteSearch("Objekt Nord", "steuerberatung");
    expect(res.documents.hits.map((hit) => [hit.id, hit.fundstelle])).toEqual([
      [mitPosition!.id, "Position: Farbe für Objekt Nordflügel"],
      [mitNotiz!.id, "Notiz: Fahrt zum Objekt Nord"],
    ]);

    const liste = await belege.belegliste({ suche: "objekt nordflugel" }, "SKR03");
    expect(liste.documents.map((doc) => doc.id)).toEqual([mitPosition!.id]);
    expect(liste.anzahl.treffer).toBe(1);
  });

  it("liefert der Rechnungsliste die Treffer aus Positionen, für die Steuerberatung ohne Entwürfe", async () => {
    const fest = await entwurf("2026-11-02", [{ description: "Wartung Objekt Nord" }]);
    await invoices.finalizeInvoice(actor, fest.id, kleinunternehmerStand);
    const offen = await entwurf("2026-11-03", [{ description: "Wartung Objekt Nord" }]);
    expect((await invoices.invoiceIdsByText("Objekt Nord", { includeDrafts: true })).sort()).toEqual([fest.id, offen.id].sort());
    expect(await invoices.invoiceIdsByText("Objekt Nord", { includeDrafts: false })).toEqual([fest.id]);
    expect(await invoices.invoiceIdsByText("No", { includeDrafts: true })).toEqual([]);
  });

  type Knoten = { "Node Type": string; "Relation Name"?: string; "Index Name"?: string; Filter?: string; Plans?: Knoten[] };
  const knoten = (k: Knoten): Knoten[] => [k, ...(k.Plans ?? []).flatMap(knoten)];

  it("nutzt bei 10.000 Rechnungen mit Positionen und 20.000 Belegen mit Positionen die Trigramm-Indizes", async () => {
    await sql.begin(async (tx) => {
      await tx`insert into invoices (id, status, issue_date, contact_id, buyer, seller, format, payment_term_days, due_date, intro, note)
        select md5('inv' || i)::uuid, 'draft', date '2020-01-01' + (i % 2000), null, jsonb_build_object('name', 'Kunde ' || (i % 500)), '{}'::jsonb, 'zugferd', 14,
          date '2020-01-15' + (i % 2000), 'Einleitung ' || md5(i::text), 'Hinweis ' || md5(i::text)
        from generate_series(1, 10000) i`;
      await tx`insert into invoice_lines (invoice_id, position, description, detail, quantity, unit, unit_price, tax_rate, net)
        select md5('inv' || i)::uuid, p, 'Leistung ' || md5(i::text || p), 'Text ' || md5(p::text || i), 1000, 'Std.', 10000, 1900, 10000
        from generate_series(1, 10000) i, generate_series(1, 3) p`;
      await tx`insert into documents (id, supplier_name, filename, mime_type, size, sha256, note)
        select md5('doc' || i)::uuid, 'Lieferant ' || i, 'beleg-' || i || '.pdf', 'application/pdf', 1, md5(i::text), 'Notiz ' || md5(i::text)
        from generate_series(1, 20000) i`;
      await tx`insert into document_splits (document_id, position, description, tax_rate, net, tax)
        select md5('doc' || i)::uuid, 1, 'Position ' || md5('d' || i), 1900, 100, 19 from generate_series(1, 20000) i`;
    });
    for (const tabelle of ["invoices", "invoice_lines", "documents", "document_splits"]) await sql.unsafe(`vacuum analyze ${tabelle}`);

    const { rechnungenSearchParts } = await import("../modules/rechnungen/search.ts");
    const { belegeSearchParts } = await import("../modules/belege/search.ts");
    const { searchPartsQuery } = await import("../db/search-parts.ts");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    const dialect = new PgDialect();
    for (const [name, query] of [
      ["rechnungen", dialect.sqlToQuery(searchPartsQuery(rechnungenSearchParts("Objekt Nord", ["invoices"], { includeDrafts: true })))],
      ["belege", dialect.sqlToQuery(searchPartsQuery(belegeSearchParts("Objekt Nord", ["documents"])))],
    ] as const) {
      const [row] = await sql.unsafe(`explain (format json) ${query.sql}`, query.params as never[]);
      const alle = knoten((row as unknown as { "QUERY PLAN": { Plan: Knoten }[] })["QUERY PLAN"][0]!.Plan);
      const indizes = alle.map((k) => k["Index Name"]).filter(Boolean);
      // Teuer ist, jede Zeile einer großen Tabelle mit haben_unaccent zu prüfen. Ganz lesen ohne Filter (für einen Hash
      // Join über die gefundenen Ids) darf PostgreSQL, ebenso kleine Tabellen wie contacts.
      const gross = ["invoices", "invoice_lines", "documents", "document_splits"];
      const seqScans = alle
        .filter((k) => k["Node Type"] === "Seq Scan" && gross.includes(k["Relation Name"] ?? "") && k.Filter?.includes("haben_unaccent"))
        .map((k) => k["Relation Name"]);
      if (name === "rechnungen") expect(indizes).toEqual(expect.arrayContaining(["invoice_lines_text_trgm_idx", "invoices_texte_trgm_idx"]));
      else expect(indizes).toEqual(expect.arrayContaining(["document_splits_description_trgm_idx", "documents_note_trgm_idx"]));
      expect({ name, seqScans }).toEqual({ name, seqScans: [] });
    }
  }, 120_000);
});
