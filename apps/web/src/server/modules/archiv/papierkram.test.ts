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

function mockPapierkram(pdfMissing = false) {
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
          invoice_no: "RE-PK-1",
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
});
