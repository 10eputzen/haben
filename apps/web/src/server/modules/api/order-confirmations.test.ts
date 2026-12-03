import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, testDatabaseUrl } from "../../test-db.ts";

describe.skipIf(!testDatabaseUrl)("REST-API für festgeschriebene Auftragsbestätigungen (Postgres)", () => {
  const path = "/auftragsbestaetigungen";
  const actor = "auftrag-test";
  const lines = [{ description: "Bausatz Alpha", quantity: 2000, unit: "Stk." as const, unitPrice: 2500, taxRate: 1900 as const }];
  let sql: postgres.Sql;
  let contactId: string;
  let writer: string;
  let reader: string;
  let unrelated: string;
  let api: typeof import("./index.ts");
  let rechnungen: typeof import("../rechnungen/index.ts");

  beforeAll(async () => {
    sql = await setupTestDb();
    api = await import("./index.ts");
    rechnungen = await import("../rechnungen/index.ts");
    const { createContact } = await import("../stammdaten/index.ts");
    const { CONTACT_DEFAULTS } = await import("./schemas.ts");
    const { createMcpToken, setMcpEnabled } = await import("../mcp/index.ts");
    await sql`insert into "user"(id, name, email, role) values (${actor}, 'Testkonto', 'konto@example.test', 'inhaber')`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, iban, bic, bank)
      values (1, 'Belegtest Alpha', 'Prüfweg 1', '00001', 'Testort', 'firma@example.test', '123/456/78901', 'BY',
              'DE36000000000000000000', 'TESTDE00XXX', 'Testbank')`;
    contactId = (await createContact(actor, { ...CONTACT_DEFAULTS, name: "Belegtest Beta", strasse: "Prüfweg 2", plz: "00002", ort: "Testort" })).id;
    await setMcpEnabled(actor, true);
    const token = async (scope: import("../mcp/index.ts").TokenScope) =>
      (await createMcpToken({ name: scope, days: 30, scopes: [scope] }, new Date(), actor)).token;
    writer = await token("auftragsbestaetigungen:anlegen");
    reader = await token("auftragsbestaetigungen:lesen");
    unrelated = await token("angebote:entwuerfe");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  function call(method: string, route = path, body?: unknown, token = writer) {
    return api.handleApiRequest(
      new Request(`http://localhost:3000/api/v1${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  }

  it("veröffentlicht Rechte und PDF-Ausgabe in OpenAPI", async () => {
    const { paths } = await (await call("GET", "/openapi.json")).json();
    expect(paths[path].post.security).toEqual([{ token: ["auftragsbestaetigungen:anlegen"] }]);
    expect(paths[`${path}/{id}/pdf`].get).toMatchObject({
      security: [{ token: ["auftragsbestaetigungen:lesen"] }],
      responses: { 200: { content: { "application/pdf": {} } } },
    });
  });

  it.each(["1999-12-31", "2126-10-08"])("weist Belegdatum %s außerhalb des Jahresarchivs ab", async (issueDate) => {
    const external = { externalSource: "testshop", externalId: issueDate };
    expect((await call("POST", path, { ...external, issueDate, contactId, lines })).status).toBe(400);
    expect((await call("POST", path, { ...external, issueDate, quoteId: crypto.randomUUID() })).status).toBe(400);
  });

  it("legt eine Shop-Bestellung bei paralleler Wiederholung einmal an und liefert das gespeicherte PDF", async () => {
    const external = { externalSource: "testshop", externalId: "TEST-001" };
    const input = { ...external, contactId, issueDate: "2026-10-08", lines };
    expect((await call("POST", path, { ...input, externalId: undefined })).status).toBe(400);
    expect((await call("POST", path, input, reader)).status).toBe(403);
    expect((await call("GET", path, undefined, unrelated)).status).toBe(403);
    const results = await Promise.all([call("POST", path, input), call("POST", path, input)]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(results.map((response) => response.json()));
    expect(second).toEqual(first);
    expect(first).toMatchObject({ ...external, contactId, number: "AB-2026-001", quoteId: null, net: 5000, gross: 5950 });
    expect(results[0]!.headers.get("location")).toBe(`/api/v1${path}/${first.id}`);
    expect((await call("GET", `${path}?externalSource=testshop`, undefined, reader)).status).toBe(400);
    expect(await (await call("GET", `${path}?externalSource=testshop&externalId=TEST-001`, undefined, reader)).json()).toMatchObject({
      data: [first],
      total: 1,
    });
    const pdf = () => call("GET", `${path}/${first.id}/pdf`, undefined, reader);
    const download = await pdf();
    expect(download.headers.get("content-type")).toBe("application/pdf");
    expect(download.headers.get("content-disposition")).toContain("Auftragsbestaetigung-AB-2026-001.pdf");
    const bytes = Buffer.from(await download.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    await sql`update company set name = 'Belegtest Gamma' where id = 1`;
    expect(Buffer.from(await (await pdf()).arrayBuffer())).toEqual(bytes);
    expect(await (await call("POST", path, { ...input, lines: [{ ...lines[0], unitPrice: 3000 }] })).json()).toEqual(first);
    expect(await sql`select 1 from invoices`).toHaveLength(0);
    expect(await sql`select 1 from journal_entries`).toHaveLength(0);
    expect(await sql`select 1 from mail_log`).toHaveLength(0);
    expect(await sql`select 1 from quotes`).toHaveLength(0);
    expect(
      await sql`select actor, new_value -> 'omitted_sha256' ->> 'pdf' as hash
      from audit_log where table_name = 'order_confirmations' and row_id = ${first.id}`,
    ).toEqual([{ actor: expect.stringMatching(/^api:.*:auftragsbestaetigungen:anlegen$/), hash: expect.stringMatching(/^[a-f0-9]{64}$/) }]);
    await expect(sql`update order_confirmations set pdf = 'falsch'`).rejects.toThrow();
    await expect(sql`delete from order_confirmations`).rejects.toThrow();
    await expect(sql`truncate order_confirmations`).rejects.toThrow();
  });

  it("verwendet nur ausgewählte Angebotspositionen und vergibt nach einem Fehler keine Nummer", async () => {
    const quote = await rechnungen.finalizeQuote(
      actor,
      (
        await rechnungen.createQuoteDraft(actor, {
          contactId,
          issueDate: "2027-01-01",
          validUntil: "2027-01-31",
          serviceFrom: null,
          serviceTo: null,
          note: "",
          lines: [...lines, { ...lines[0]!, description: "Zubehör", kind: "optional" }],
        })
      ).id,
    );
    const input = { quoteId: quote.id, issueDate: "2027-01-02", externalSource: "testshop", externalId: "TEST-002" };
    expect((await call("POST", path, input)).status).toBe(422);
    await rechnungen.setQuoteDecision(actor, quote.id, "angenommen");
    const preview = await rechnungen.confirmationQuotePreview(quote.id);
    const created = await call("POST", path, input);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ quoteId: quote.id, number: "AB-2027-001", net: 5000, gross: 5950 });
    await rechnungen.setQuoteDecision(actor, quote.id, "angenommen", [2]);
    await expect(
      rechnungen.createOrderConfirmation(actor, { quoteId: quote.id }, "2027-01-02", {
        id: crypto.randomUUID(),
        selection: preview.selection,
      }),
    ).rejects.toThrow(/Auswahl des Angebots hat sich geändert/);
    const number = await call("POST", path, { ...input, externalId: "TEST-003" });
    expect(await number.json()).toMatchObject({ number: "AB-2027-002", gross: 11900 });
  });

  it("liest eine Auftragsbestätigung über ihre ID und meldet 404 für unbekannte IDs", async () => {
    const external = { externalSource: "testshop", externalId: "TEST-GET-ID" };
    const created = await (await call("POST", path, { ...external, contactId, issueDate: "2028-03-14", lines })).json();
    const fetched = await call("GET", `${path}/${created.id}`, undefined, reader);
    expect(fetched.status).toBe(200);
    expect(await fetched.json()).toEqual(created);
    const missing = crypto.randomUUID();
    expect((await call("GET", `${path}/${missing}`, undefined, reader)).status).toBe(404);
    expect((await call("GET", `${path}/${missing}/pdf`, undefined, reader)).status).toBe(404);
  });

  it("löst Platzhalter in Einleitung und Hinweis mit Bestätigungsnummer, Datum und Betrag auf", async () => {
    const external = { externalSource: "testshop", externalId: "TEST-PLATZHALTER" };
    const response = await call("POST", path, {
      ...external,
      contactId,
      issueDate: "2028-05-09",
      intro: "{art} {nummer} für {kunde} vom {datum}",
      note: "Betrag {betrag}, gültig {gueltig}, fällig {faellig}",
      lines,
    });
    expect(response.status).toBe(201);
    const created = await response.json();
    const [stored] = await sql<{ intro: string; note: string }[]>`
      select document ->> 'intro' as intro, document ->> 'note' as note
      from order_confirmations where id = ${created.id}`;
    expect(stored).toEqual({
      intro: `Auftragsbestätigung ${created.number} für Belegtest Beta vom 09.05.2028`,
      note: "Betrag 59,50\u00a0€, gültig , fällig ",
    });
  });
});
