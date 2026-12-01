import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { today as heute } from "../../today.ts";

/*
 * Offene Gutschriften aus der Altbuchhaltung als offener Posten (#472). Daten erfunden.
 *
 * Was das Altprogramm schon gemeldet hat, nimmt Haben wie im Abgleich an (legacyVatByMonth): Vorsteuer und ihre Minderung
 * nach dem Belegdatum (§ 17 Abs. 1 Satz 2 und 8 UStG), Umsatzsteuer bei Ist mit der Zahlung (§ 13 Abs. 1 Nr. 1 Buchst. b
 * UStG). Eine Gutschrift vom Lieferanten und eine im Gutschriftverfahren (§ 14 Abs. 2 Satz 5 UStG) stehen deshalb ohne Steuer
 * in Haben; die Erstattung bzw. Zahlung zählt nur in der EÜR, im Jahr des Geldflusses (§ 11 EStG). Das Gutschriftverfahren
 * prüft sevdesk-offene-posten-arten.test.ts, mit Abruf über die API.
 */

const PDF = new TextEncoder().encode("%PDF-1.4\n% Gutschrift aus dem Altprogramm\n%%EOF\n");

function dkbCsv(rows: string[][]) {
  const header = `"Girokonto";"DE12 1203 0000 1234 5678 90"\n""\n`;
  const columns = `"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
  return new TextEncoder().encode(`${header + columns + rows.map((r) => r.map((c) => `"${c}"`).join(";")).join("\n")}\n`);
}

const K = {
  SKR03: { verbindlichkeit: "1600" },
  SKR04: { verbindlichkeit: "3300" },
} as const;

describe.skipIf(!testDatabaseUrl)("Offene Gutschriften übernehmen (Postgres)", { timeout: 30_000 }, () => {
  let sql: postgres.Sql;
  let legacy: typeof import("./legacy-open.ts");
  let bank: typeof import("../bank/index.ts");
  let figures: typeof import("../umsatzsteuer/vat-figures.ts");
  let reports: typeof import("../auswertungen/reports.ts");
  let storage: typeof import("../../storage.ts");
  const actor = "test-user";
  const year = Number(heute().slice(0, 4));
  const alt = year - 1;

  beforeAll(async () => {
    sql = await setupTestDb();
    legacy = await import("./legacy-open.ts");
    bank = await import("../bank/index.ts");
    figures = await import("../umsatzsteuer/vat-figures.ts");
    reports = await import("../auswertungen/reports.ts");
    storage = await import("../../storage.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  async function setup(kontenrahmen: "SKR03" | "SKR04", versteuerung: "ist" | "soll") {
    await leeren(sql)`truncate allocations, bank_transactions, bank_imports, bank_accounts, journal_lines, journal_entries, document_amounts, documents,
      invoice_lines, invoices, lexoffice_voucher_files, lexoffice_vouchers, lexoffice_imports, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban, versteuerung, kontenrahmen)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '+49 941 1', '198/113/10010',
              'DE123456789', 'BY', 'DE89370400440532013000', ${versteuerung}, ${kontenrahmen})`;
    await sql`insert into lexoffice_imports (status, progress) values ('fertig', ${JSON.stringify({ phase: "fertig" })}::jsonb)`;
  }

  /** Am 31.12. offene Gutschrift mit PDF; Beträge negativ wie gespeichert, im Januar ausgeglichen */
  async function gutschrift(values: {
    type: string;
    direction: "einnahme" | "ausgabe";
    number: string;
    net: number;
    tax: number;
    rate?: number;
    category?: string;
    /** Zeilen je Satz, sonst eine aus Netto und Steuer */
    taxes?: { rate: number; net: number; tax: number }[];
  }) {
    const rate = values.rate ?? 1900;
    const gross = values.net + values.tax;
    const payment = {
      status: "balanced",
      openAmount: 0,
      paidDate: null,
      items: [
        {
          type: "partPaymentFinancialTransaction",
          date: `${year}-01-12`,
          amount: -gross,
        },
      ],
    };
    const [row] = await sql`insert into lexoffice_vouchers (source, lexoffice_id, import_id, type, direction, number, date, due_date, status,
        contact_name, net, tax, gross, taxes, categories, payment, raw)
      values ('lexoffice', ${crypto.randomUUID()}, (select id from lexoffice_imports limit 1), ${values.type},
        ${values.direction}, ${values.number}, ${`${alt}-12-15`}, ${`${alt}-12-29`}, 'paid', 'Kontor Hansen',
        ${values.net}, ${values.tax}, ${gross}, ${JSON.stringify(values.taxes ?? [{ rate, net: values.net, tax: values.tax }])}::jsonb,
        ${JSON.stringify(values.category ? [{ categoryId: "x", name: values.category, rate, net: values.net, tax: values.tax }] : [])}::jsonb,
        ${JSON.stringify(payment)}::jsonb, '{}'::jsonb)
      returning id`;
    const sha = await storage.storeFile(PDF);
    await sql`insert into lexoffice_voucher_files (voucher_id, role, filename, mime_type, sha256, size)
      values (${row!.id}, 'pdf', ${`${values.number}.pdf`}, 'application/pdf', ${sha}, ${PDF.byteLength})`;
    return row!.id as string;
  }

  async function lines(documentId: string) {
    const rows =
      await sql`select e.date::text as date, l.account, l.debit, l.credit, l.tax_code from journal_lines l join journal_entries e on e.id = l.entry_id
      where e.source_type = 'document' and e.source_id = ${documentId} order by l.account`;
    return rows.map((r) => [r.date, r.account, r.debit, r.credit, r.tax_code]);
  }

  async function pay(reference: string, amount: string) {
    await bank.importStatement(
      actor,
      {
        bytes: dkbCsv([
          [
            `12.01.${String(year).slice(2)}`,
            `12.01.${String(year).slice(2)}`,
            "Gebucht",
            "Kontor Hansen",
            "Testfirma",
            reference,
            "Umsatz",
            "DE02100100100006820101",
            amount,
            "",
            "",
            "",
          ],
        ]),
        filename: `${reference}.csv`,
      },
      null,
    );
    const [tx] = await sql`select id from bank_transactions order by created_at desc limit 1`;
    return tx!.id as string;
  }

  /** Alle Kennzahlen des Januars, in denen Haben etwas meldet */
  async function januar() {
    const f = await figures.computeVatFigures({ year, month: 1 });
    return {
      kz81: f.kz81,
      tax81: f.tax81,
      kz86: f.kz86,
      tax86: f.tax86,
      kz66: f.kz66,
    };
  }
  const nichts = { kz81: 0, tax81: 0, kz86: 0, tax86: 0, kz66: 0 };

  describe.each(["SKR03", "SKR04"] as const)("%s", (kontenrahmen) => {
    const k = K[kontenrahmen];

    beforeEach(async () => {
      await setup(kontenrahmen, "ist");
    });

    it.each(["ist", "soll"] as const)(
      "%s: Gutschrift vom Lieferanten ist eine Forderung; Beleg mit negativen Beträgen, die Erstattung mindert die Ausgaben, nicht die Vorsteuer",
      async (versteuerung) => {
        await sql`update company set versteuerung = ${versteuerung}`;
        const id = await gutschrift({
          type: "purchasecreditnote",
          direction: "ausgabe",
          number: "GS-L-2",
          net: -5_000,
          tax: -950,
          category: "Bürobedarf",
        });
        expect((await legacy.openLegacyItems()).map((i) => [i.number, i.claim, i.open, i.blocker])).toEqual([["GS-L-2", "receivable", 5_950, null]]);

        expect(await legacy.takeOverAll(actor)).toEqual([{ number: "GS-L-2" }]);
        const [doc] = await sql`select id, status, net, tax, gross, note, erstattet_bezahltes from documents where lexoffice_voucher_id = ${id}`;
        expect(doc).toMatchObject({
          status: "gebucht",
          net: -5_000,
          tax: -950,
          gross: -5_950,
          erstattet_bezahltes: false,
        });
        expect(doc!.note).toMatch(/Minderung der Vorsteuer ist dort schon angemeldet/);
        // Verbindlichkeiten im Soll: die Forderung an den Lieferanten; der Saldenvortrag trägt sie, ohne Steuer
        expect(await lines(doc!.id)).toEqual([
          [`${year}-01-01`, k.verbindlichkeit, 5_950, 0, null],
          [`${year}-01-01`, "9000", 0, 5_950, null],
        ]);

        const transactionId = await pay("GS-L-2", "59,50");
        expect((await bank.openItems()).map((i) => [i.type, i.id])).toEqual([["document", doc!.id]]);
        await bank.allocate(actor, {
          kind: "document",
          transactionId,
          documentId: doc!.id,
          amount: 5_950,
        });
        expect(await bank.openItems()).toEqual([]);
        const [saldo] = await sql`select coalesce(sum(debit) - sum(credit), 0) as saldo from journal_lines where account = ${k.verbindlichkeit}`;
        expect(Number(saldo!.saldo)).toBe(0);
        // Die Minderung der Vorsteuer hat das Altprogramm im Dezember gemeldet
        expect(await januar()).toEqual(nichts);
        // Zufluss im Januar mindert die Ausgaben des ersten Jahres in Haben (§ 11 EStG), brutto wie jeder Beleg
        const euer = await reports.euerForYear(year);
        expect(euer.totalAusgaben).toBe(-5_950);
        // Verprobung je Monat, Belege gegen Buchung und EÜR des Jahres ohne Abweichung
        const abgleich = await import("../auswertungen/abgleich.ts");
        expect(abgleich.abweichungen((await abgleich.abgleichJahr(year, heute())).zeilen)).toEqual([]);
      },
    );

    it.each(["ist", "soll"] as const)("%s: Gutschrift an einen Kunden bleibt gesperrt, mit Grund", async (versteuerung) => {
      await sql`update company set versteuerung = ${versteuerung}`;
      const id = await gutschrift({
        type: "salescreditnote",
        direction: "einnahme",
        number: "GS-L-1",
        net: -10_000,
        tax: -1_900,
      });
      const [item] = await legacy.openLegacyItems();
      expect(item).toMatchObject({
        number: "GS-L-1",
        claim: "payable",
        open: 11_900,
        blocker: expect.stringMatching(/^Gutschrift an einen Kunden – /),
      });
      await expect(legacy.takeOverLegacyItem(actor, id)).rejects.toThrow(/Nicht übernehmbar/);
      expect(await legacy.takeOverAll(actor)).toEqual([]);
      expect(await sql`select id from invoices`).toHaveLength(0);
      expect(await sql`select id from documents`).toHaveLength(0);
    });
  });

  it("übernimmt eine Gutschrift vom Lieferanten mit Plus und Minus in verschiedenen Sätzen", async () => {
    // Haben nimmt Plus und Minus nur im selben Satz nicht an (satzIssues in document-split.ts); die Übernahme schreibt je Satz eine Zeile
    await setup("SKR03", "ist");
    const id = await gutschrift({
      type: "purchasecreditnote",
      direction: "ausgabe",
      number: "GS-M",
      net: -5_000,
      tax: -1_070,
      taxes: [
        { rate: 1900, net: -6_000, tax: -1_140 },
        { rate: 700, net: 1_000, tax: 70 },
      ],
    });
    const [item] = await legacy.openLegacyItems();
    expect([item?.claim, item?.open, item?.blocker]).toEqual(["receivable", 6_070, null]);
    expect(await legacy.takeOverAll(actor)).toEqual([{ number: "GS-M" }]);
    const [doc] = await sql`select id, gross from documents where lexoffice_voucher_id = ${id}`;
    expect(doc!.gross).toBe(-6_070);
    expect(await januar()).toEqual(nichts);
  });

  it("übernimmt eine Eingangsrechnung mit einer Minuszeile zu einem anderen Satz wie bisher", async () => {
    // Haben nimmt Plus und Minus nur im selben Satz nicht an (satzIssues in document-split.ts, belege.md „Buchung“)
    await setup("SKR03", "soll");
    const id = await gutschrift({
      type: "purchaseinvoice",
      direction: "ausgabe",
      number: "ER-M",
      net: 9_000,
      tax: 1_830,
      taxes: [
        { rate: 1900, net: 10_000, tax: 1_900 },
        { rate: 700, net: -1_000, tax: -70 },
      ],
    });
    const [item] = await legacy.openLegacyItems();
    expect([item?.claim, item?.open, item?.blocker]).toEqual(["payable", 10_830, null]);
    expect(await legacy.takeOverAll(actor)).toEqual([{ number: "ER-M" }]);
    const [doc] = await sql`select id from documents where lexoffice_voucher_id = ${id}`;
    expect(await sql`select tax_rate, net, tax from document_amounts where document_id = ${doc!.id} order by tax_rate desc`).toEqual([
      { tax_rate: 1900, net: 10_000, tax: 1_900 },
      { tax_rate: 700, net: -1_000, tax: -70 },
    ]);
  });
});
