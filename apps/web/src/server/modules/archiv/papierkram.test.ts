import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

const DOMAIN = "testfirma";
const KEY = "papierkram-test-token";
const ACTOR = "papierkram-test";
const login = { domain: DOMAIN, apiKey: KEY };
const companies = [
  {
    id: 11,
    name: "Nordlicht GmbH",
    contact_type: "customer",
    customer_no: "K-16",
    postal_street: "Hafen 7",
    postal_zip: "28195",
    postal_city: "Bremen",
    postal_country: "Deutschland",
  },
  { id: 12, name: "Werkstatt Beispiel", contact_type: "supplier", supplier_no: "L-9", physical_country: "Österreich", record_state: "archived" },
];

function mockPapierkram(pdfMissing = false, number = "RE-PK-1", expense = false) {
  return vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = new URL(String(input));
    expect(url.host).toBe("testfirma.papierkram.de");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    const page = (entries: object[]) => Response.json({ type: "list", page: 1, has_more: false, entries });
    switch (url.pathname) {
      case "/api/v1/info":
        return Response.json({ api: { version: "1.0.0" } });
      case "/api/v1/contact/companies":
        return page(companies);
      case "/api/v1/contact/companies/11/persons":
        return page([{ id: 21, first_name: "Helene", last_name: "Beispiel", email: "helene@example.org", position: "Einkauf" }]);
      case "/api/v1/contact/companies/12/persons":
        return page([]);
      case "/api/v1/income/invoices":
        return page([
          { id: 41, state: "paid", invoice_no: "RE-PK-1" },
          { id: 42, state: "draft" },
        ]);
      case "/api/v1/income/invoices/41":
        return Response.json({
          id: 41,
          type: "invoice",
          invoice_no: number,
          state: "paid",
          paid_at_date: "2025-11-12",
          document_date: "2025-10-11",
          total_net: 100,
          total_vat: 19,
          total_gross: 119,
          outstanding_amount: "119.00",
          down_payment_total_gross: 0,
          customer: { id: 11, name: "Nordlicht GmbH" },
          line_items: [{ type_of: "position", vat_rate: "19 %", total_net: 100, total_vat: 19, total_gross: 119 }],
        });
      case "/api/v1/income/invoices/41/pdf":
        return pdfMissing ? new Response(null, { status: 404 }) : new Response("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
      case "/api/v1/expense/vouchers":
        return page(expense ? [{ id: 71, state: "paid", voucher_no: "AUS-PK-1" }] : []);
      case "/api/v1/expense/vouchers/71":
        return Response.json({
          id: 71,
          type: "expense_voucher",
          voucher_no: "AUS-PK-1",
          state: "paid",
          document_date: "2025-11-06",
          amount: 58.85,
          provenance: "domestic",
          entertainment_reason: "Projektbesprechung",
          creditor: { id: 12, name: "Werkstatt Beispiel" },
          line_items: [
            { name: "Getränke", amount: 13.96, vat_rate: "19%" },
            { name: "Speisen", amount: 44.89, vat_rate: "7%" },
          ],
          documents: [{ id: 73, type: "document", uri: "https://beispiel.invalid/beleg.jpg" }],
        });
      case "/api/v1/expense/vouchers/71/pdf":
        return new Response("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
      case "/api/v1/income/estimates":
        return page([]);
      case "/api/v1/banking/bank_connections":
        return page([{ id: 51, name: "Testkonto" }]);
      case "/api/v1/banking/bank_connections/51":
        return Response.json({ id: 51, name: "Testkonto", account_type: "bank", iban: "DE89 3704 0044 0532 0130 00" });
      case "/api/v1/banking/transactions":
        expect(url.searchParams.get("bank_connection_id")).toBe("51");
        return page([
          {
            id: 61,
            state: "cleared",
            value: 1293.61,
            currency: "EUR",
            bdate: "2025-11-24T00:00:00+01:00",
            valuta: "2025-11-24T00:00:00+01:00",
            bank_connection: { id: 51 },
            usage: "Beispiel",
            from: { name: "Musterkunde" },
            saldo: { value: 10346 },
          },
          {
            id: 62,
            state: "imported",
            value: -3.92,
            currency: "EUR",
            bdate: "2025-11-10T00:00:00+01:00",
            valuta: "2025-11-09T00:00:00+01:00",
            bank_connection: { id: 51 },
          },
        ]);
      default:
        return new Response(null, { status: 404 });
    }
  });
}

describe.skipIf(!testDatabaseUrl)("Papierkram-Umzug: Zugang, Kontakte und Rechnungen (Postgres)", () => {
  let sql: postgres.Sql;
  let papierkram: typeof import("./papierkram.ts");
  beforeAll(async () => {
    sql = await setupTestDb();
    papierkram = await import("./papierkram.ts");
  }, 30_000);
  afterAll(async () => sql?.end());

  beforeEach(async () => {
    await leeren(sql)`truncate papierkram_connection, lexoffice_imports, contacts cascade`;
  });

  it("prüft den API-Zugang vor dem Speichern und schützt den Token im Audit", async () => {
    const denied = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    await expect(papierkram.savePapierkramKey(ACTOR, login, denied)).rejects.toThrow("HTTP 401");
    expect(await papierkram.papierkramConnectionStatus()).toBeNull();

    await expect(papierkram.savePapierkramKey(ACTOR, login, mockPapierkram())).resolves.toEqual({ domain: DOMAIN });
    expect(await papierkram.papierkramConnectionStatus()).toMatchObject({ domain: DOMAIN, createdAt: expect.any(Date) });
    const [secret] = await sql`select ciphertext from papierkram_connection`;
    expect(Buffer.from(secret!.ciphertext).toString("utf8")).not.toContain(KEY);
    expect(await sql`select distinct actor, new_value ? 'ciphertext' as has_key from audit_log where table_name = 'papierkram_connection'`).toEqual([
      { actor: ACTOR, has_key: false },
    ]);
    await expect(sql`truncate papierkram_connection`).rejects.toThrow();
    await papierkram.removePapierkramKey(ACTOR);
    expect(await papierkram.papierkramConnectionStatus()).toBeNull();
  });

  it("übernimmt Kontakte und festgeschriebene Rechnungen samt PDF bei Wiederholung nur einmal", async () => {
    const fetch = mockPapierkram();
    await papierkram.savePapierkramKey(ACTOR, login, fetch);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });
    expect(await papierkram.latestPapierkramImport()).toMatchObject({ status: "fertig", progress: { contacts: 2, failed: [] } });
    expect(
      await sql`select papierkram_id, kundennummer, lieferantennummer, land, is_customer, is_supplier, archived_at is not null as archiviert
      from contacts order by papierkram_id`,
    ).toEqual([
      { papierkram_id: "testfirma/11", kundennummer: "K-16", lieferantennummer: null, land: "DE", is_customer: true, is_supplier: false, archiviert: false },
      { papierkram_id: "testfirma/12", kundennummer: null, lieferantennummer: "L-9", land: "AT", is_customer: false, is_supplier: true, archiviert: true },
    ]);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });
    expect(await papierkram.latestPapierkramImport()).toMatchObject({ status: "fertig", progress: { contacts: 0, failed: [] } });
    expect(
      await sql`select p.name, p.email, p.funktion from contact_persons p join contacts c on c.id=p.contact_id
      where c.papierkram_id = 'testfirma/11'`,
    ).toEqual([{ name: "Helene Beispiel", email: "helene@example.org", funktion: "Einkauf" }]);
    expect(await sql`select count(*)::int as anzahl from contacts`).toEqual([{ anzahl: 2 }]);
    expect(
      await sql`select v.lexoffice_id, v.number, v.gross, v.status, c.papierkram_id, v.payment->>'paidDate' as ausgeglichen
      from lexoffice_vouchers v join contacts c on c.id=v.contact_id where v.source='papierkram'`,
    ).toEqual([
      {
        lexoffice_id: "papierkram/testfirma/invoice/41",
        number: "RE-PK-1",
        gross: 11900,
        status: "paid",
        papierkram_id: "testfirma/11",
        ausgeglichen: "2025-11-12",
      },
    ]);
    expect(await sql`select count(*)::int as anzahl from lexoffice_voucher_files`).toEqual([{ anzahl: 1 }]);
    expect(await sql`select count(*)::int as anzahl from legacy_voucher_payments where source='papierkram'`).toEqual([{ anzahl: 0 }]);
    const { paymentHistoryIssue, settledOn } = await import("../auswertungen/index.ts");
    const [voucher] = await sql`select source, gross, status, payment from lexoffice_vouchers where source='papierkram'`;
    expect(paymentHistoryIssue({ source: "papierkram", gross: 11900, status: "paid", payment: voucher!.payment })).toContain("keine Einzelzahlungen");
    expect(settledOn({ source: "papierkram", gross: 11900, status: "paid", payment: voucher!.payment })).toBe("2025-11-12");
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/41/pdf"))).toHaveLength(1);
    expect(await sql`select count(*)::int as anzahl from journal_entries`).toEqual([{ anzahl: 0 }]);
    const { openLegacyItems } = await import("./legacy-open.ts");
    expect(await openLegacyItems("2025-11-11")).toEqual(
      expect.arrayContaining([expect.objectContaining({ number: "RE-PK-1", openKnown: false, blocker: expect.stringContaining("keine Einzelzahlungen") })]),
    );
    expect((await openLegacyItems("2025-11-12")).some(({ number }) => number === "RE-PK-1")).toBe(false);
    const { reconciliation } = await import("./umzug-abgleich.ts");
    const year = (await reconciliation()).years.find((item) => item.year === 2025);
    expect(year).toMatchObject({
      einnahmen: { gross: 11900 },
      vat: [],
      vatIssue: expect.stringContaining("Papierkram"),
      checks: expect.arrayContaining([expect.objectContaining({ ok: false, label: "Papierkram-Steuerdaten abgeglichen" })]),
    });
  });

  it("holt ein zunächst fehlendes Rechnungs-PDF am selben Archivbeleg nach", async () => {
    const missing = mockPapierkram(true);
    await papierkram.savePapierkramKey(ACTOR, login, missing);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch: missing });
    const [before] = await sql`select id, raw from lexoffice_vouchers where source = 'papierkram'`;
    expect(await sql`select state from legacy_file_states where voucher_id = ${before!.id}`).toEqual([{ state: "abruf_fehlgeschlagen" }]);
    expect(await sql`select count(*)::int as anzahl from lexoffice_voucher_files`).toEqual([{ anzahl: 0 }]);

    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch: mockPapierkram() });
    expect(await sql`select id, raw from lexoffice_vouchers where source = 'papierkram'`).toEqual([before]);
    expect(await sql`select voucher_id, role from lexoffice_voucher_files`).toEqual([{ voucher_id: before!.id, role: "pdf" }]);
    expect(await sql`select state from legacy_file_states where voucher_id = ${before!.id} order by created_at`).toEqual([
      { state: "abruf_fehlgeschlagen" },
      { state: "nachgeladen" },
    ]);
  });

  it("archiviert beide Papierkram-Bankzustände mit Konto und Originalwert und lässt den Bankabgleich unverändert", async () => {
    const fetch = mockPapierkram();
    await papierkram.savePapierkramKey(ACTOR, login, fetch);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });
    expect(await papierkram.latestPapierkramImport()).toMatchObject({
      status: "fertig",
      progress: { papierkramBank: { imported: 2, known: 0, accounts: 1 }, failed: [] },
    });
    expect(
      await sql`select status, date::text, value_date::text, amount, account_iban, account_id, raw->'saldo' as saldo
      from legacy_bank_transactions where source='papierkram' order by date`,
    ).toEqual([
      {
        status: "imported",
        date: "2025-11-10",
        value_date: "2025-11-09",
        amount: -392,
        account_iban: "DE89370400440532013000",
        account_id: "papierkram/testfirma/account/51",
        saldo: null,
      },
      {
        status: "cleared",
        date: "2025-11-24",
        value_date: "2025-11-24",
        amount: 129361,
        account_iban: "DE89370400440532013000",
        account_id: "papierkram/testfirma/account/51",
        saldo: { value: 10346 },
      },
    ]);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });
    expect(await papierkram.latestPapierkramImport()).toMatchObject({
      status: "fertig",
      progress: { papierkramBank: { imported: 0, known: 2, accounts: 1 }, failed: [] },
    });
    expect(await sql`select count(*)::int as anzahl from bank_transactions`).toEqual([{ anzahl: 0 }]);
    expect(await sql`select count(*)::int as anzahl from journal_entries`).toEqual([{ anzahl: 0 }]);
    const { legacyBankFile } = await import("./export-legacy-bank.ts");
    const file = await legacyBankFile(2025);
    expect(file?.path).toBe("lexoffice/bankumsaetze.csv");
    const csv = file?.content instanceof Uint8Array ? new TextDecoder().decode(file.content) : "";
    expect(csv).toContain("Papierkram");
    expect(csv).toContain("1293,61");
    expect(csv).toContain("-3,92");
  });

  it("zeigt Bankbewegungen im Jahresabgleich je Währung, auch für ein Jahr ohne Belege", async () => {
    const fetch = mockPapierkram();
    await papierkram.savePapierkramKey(ACTOR, login, fetch);
    const importId = await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });
    await sql.begin(async (tx) => {
      await tx`select set_config('haben.actor', ${ACTOR}, true)`;
      await tx`insert into legacy_bank_transactions (import_id, source, external_id, account_id, account_kind, currency, date, amount, status, raw)
        values
          (${importId}, 'papierkram', 'usd-1', 'zweites-konto', 'bank', 'USD', '2025-01-03', 2500, 'cleared', '{}'),
          (${importId}, 'papierkram', 'eur-2', 'zweites-konto', 'bank', 'EUR', '2025-02-25', 600, 'cleared', '{}'),
          (${importId}, 'papierkram', 'eur-2024', 'zweites-konto', 'bank', 'EUR', '2024-12-31', -333, 'imported', '{}'),
          (${importId}, 'sevdesk', 'nicht-papierkram', 'anderes-quellkonto', 'bank', 'EUR', '2025-10-13', 999, '50', '{}')`;
    });

    const { reconciliation } = await import("./umzug-abgleich.ts");
    const { years } = await reconciliation();
    expect(years.find((y) => y.year === 2025)).toMatchObject({
      papierkramBank: [
        { accountId: "papierkram/testfirma/account/51", accountName: "Testkonto", currency: "EUR", count: 2, incoming: 129361, outgoing: 392 },
        { accountId: "zweites-konto", accountName: null, currency: "EUR", count: 1, incoming: 600, outgoing: 0 },
        { accountId: "zweites-konto", accountName: null, currency: "USD", count: 1, incoming: 2500, outgoing: 0 },
      ],
    });
    expect(years.find((y) => y.year === 2024)).toMatchObject({
      papierkramBank: [{ accountId: "zweites-konto", currency: "EUR", count: 1, incoming: 0, outgoing: 333 }],
      einnahmen: { count: 0, gross: 0 },
      ausgaben: { count: 0, gross: 0 },
    });
  });

  it("hängt kein PDF der inzwischen geänderten Rechnung an die frühere Archivkopie", async () => {
    const missing = mockPapierkram(true);
    await papierkram.savePapierkramKey(ACTOR, login, missing);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch: missing });

    const changed = mockPapierkram(false, "RE-PK-1-KORR");
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch: changed });
    expect(await papierkram.latestPapierkramImport()).toMatchObject({
      progress: { failed: [expect.objectContaining({ number: "RE-PK-1", message: expect.stringContaining("seit dem Archivieren geändert") })] },
    });
    expect(await sql`select number from lexoffice_vouchers where source = 'papierkram'`).toEqual([{ number: "RE-PK-1" }]);
    expect(changed.mock.calls.some(([url]) => String(url).endsWith("/41/pdf"))).toBe(false);
  });

  it("archiviert einen Ausgabebeleg mit mehreren Steuersätzen, lässt Zahlung und weitere Originale prüfbar", async () => {
    const fetch = mockPapierkram(false, "RE-PK-1", true);
    await papierkram.savePapierkramKey(ACTOR, login, fetch);
    await papierkram.startPapierkramImport(ACTOR, { wait: true, fetch });

    const [row] = await sql`select v.id, v.number, v.gross, v.net, v.tax, v.payment, c.papierkram_id, v.raw
      from lexoffice_vouchers v join contacts c on c.id=v.contact_id where v.lexoffice_id='papierkram/testfirma/expense_voucher/71'`;
    expect(row).toMatchObject({
      number: "AUS-PK-1",
      gross: 5885,
      net: 5368,
      tax: 517,
      payment: null,
      papierkram_id: "testfirma/12",
      raw: { state: "paid", entertainment_reason: "Projektbesprechung", documents: [{ id: 73, type: "document", uri: "https://beispiel.invalid/beleg.jpg" }] },
    });
    expect(await sql`select role from lexoffice_voucher_files where voucher_id = ${row!.id}`).toEqual([{ role: "pdf" }]);
    expect(await sql`select state from legacy_file_states where voucher_id = ${row!.id}`).toEqual([{ state: "anhang_fehlt" }]);
    expect(await sql`select count(*)::int as anzahl from legacy_voucher_payments`).toEqual([{ anzahl: 0 }]);
    expect(fetch.mock.calls.some(([url]) => String(url).includes("beispiel.invalid"))).toBe(false);
  });
});
