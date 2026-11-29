import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";

/** Kleinste Datei, die Haben am Inhalt als PDF erkennt; der Text macht jede Datei eindeutig */
const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe.skipIf(!testDatabaseUrl)("REST-API: Anhänge an Rechnungsentwürfen (#272, Postgres)", () => {
  let api: typeof import("./index.ts");
  let mcp: typeof import("../mcp/index.ts");
  let mcpServer: typeof import("../mcp/server.ts");
  let invoices: typeof import("../rechnungen/index.ts");
  let sql: postgres.Sql;
  const actor = "test-user";
  let contactId: string;

  beforeAll(async () => {
    sql = await setupTestDb();
    await sql`insert into "user"(id,name,email,role) values (${actor}, 'Testinhaber', 'inhaber@example.de', 'inhaber') on conflict do nothing`;
    api = await import("./index.ts");
    mcp = await import("../mcp/index.ts");
    mcpServer = await import("../mcp/server.ts");
    invoices = await import("../rechnungen/index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    mcpServer.resetRateLimitForTests();
    await leeren(sql)`truncate mcp_calls, mcp_tokens, journal_lines, journal_entries, invoice_attachments, invoice_lines, invoices,
      invoice_number_counters, documents, contact_versions, contacts, company, seals, audit_log cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, ust_id, bundesland, iban, bic, bank)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'DE123456789', 'BY',
              'DE89370400440532013000', 'COBADEFFXXX', 'Commerzbank')`;
    await mcp.setMcpEnabled(actor, true);
    const stammdaten = await import("../stammdaten/index.ts");
    contactId = (
      await stammdaten.createContact(actor, {
        name: "Hausverwaltung Musterhof GmbH",
        strasse: "Hafenstraße 5",
        plz: "20457",
        ort: "Hamburg",
        land: "DE",
        email: "",
        ustId: "",
        iban: "",
        leitwegId: "",
        defaultFormat: null,
      } as never)
    ).id;
  });

  type Scope = import("../mcp/index.ts").TokenScope;
  type Json = Record<string, unknown> & { data?: Record<string, unknown>[]; error?: { code: string; message: string } };

  async function token(scopes: Scope[], name = "Wartungssoftware") {
    return (await mcp.createMcpToken({ name, days: 30, scopes }, new Date(), actor)).token;
  }

  async function draft() {
    return invoices.createDraft(actor, {
      contactId,
      issueDate: "2026-09-01",
      serviceFrom: "2026-09-01",
      serviceTo: null,
      paymentTermDays: 14,
      format: "zugferd",
      note: "",
      lines: [{ description: "Wartung Feuerlöscher", quantity: 3000, unit: "Stk.", unitPrice: 1_500, taxRate: 1900 }],
    } as never);
  }

  async function send(tokenValue: string | null, method: string, path: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}) {
    const response = await api.handleApiRequest(
      new Request(`http://localhost:3000/api/v1${path}`, {
        method,
        headers: { ...(tokenValue ? { Authorization: `Bearer ${tokenValue}` } : {}), ...init.headers },
        body: init.body,
      }),
    );
    const text = await response.text();
    return { status: response.status, headers: response.headers, json: text ? (JSON.parse(text) as Json) : null };
  }

  /** Anhang als multipart/form-data wie mit curl -F datei=@pruefbericht.pdf */
  function upload(
    tokenValue: string,
    invoiceId: string,
    file: Uint8Array<ArrayBuffer> | null,
    filename = "Prüfbericht 2026-09.pdf",
    fields: Record<string, string> = {},
  ) {
    const form = new FormData();
    if (file) form.set("datei", new File([file], filename));
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return send(tokenValue, "POST", `/rechnungen/${invoiceId}/anhaenge`, { body: form });
  }

  const list = (tokenValue: string, invoiceId: string) => send(tokenValue, "GET", `/rechnungen/${invoiceId}/anhaenge`);

  it("Rechte: rechnungen:lesen listet nur, rechnungen:entwuerfe hängt an und entfernt; andere Rechte reichen nicht", async () => {
    const { id } = await draft();
    const lesen = await token(["rechnungen:lesen"]);
    const entwuerfe = await token(["rechnungen:entwuerfe"]);
    const belege = await token(["belege:anlegen"]);

    expect((await send(null, "GET", `/rechnungen/${id}/anhaenge`)).status).toBe(401);
    expect((await list(lesen, id)).status).toBe(200);
    expect((await list(belege, id)).status).toBe(403);
    const forbidden = await upload(lesen, id, pdf("a"));
    expect(forbidden.status).toBe(403);
    expect(forbidden.json!.error!.message).toContain("rechnungen:entwuerfe");
    expect((await upload(belege, id, pdf("a"))).status).toBe(403);
    expect(await invoices.listInvoiceAttachments(id)).toEqual([]);

    const created = await upload(entwuerfe, id, pdf("a"));
    expect(created.status).toBe(201);
    const anhangId = String(created.json!.id);
    expect((await send(lesen, "DELETE", `/rechnungen/${id}/anhaenge/${anhangId}`)).status).toBe(403);
    expect((await send(entwuerfe, "DELETE", `/rechnungen/${id}/anhaenge/${anhangId}`)).status).toBe(204);
  });

  it("hängt eine PDF an den Entwurf wie der Upload im Editor, dieselbe Datei nur einmal, mit dem Token als Akteur", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);

    const created = await upload(t, id, pdf("Prüfbericht"));
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const schemas = await import("./invoice-attachments.ts");
    const anhang = schemas.invoiceAttachmentSchema.parse(created.json);
    expect(anhang).toMatchObject({ filename: "Prüfbericht 2026-09.pdf", size: pdf("Prüfbericht").byteLength });
    expect(anhang.sha256).toMatch(/^[0-9a-f]{64}$/);
    // Derselbe Anhang, den der Editor zeigt und beim Versand anbietet
    expect((await invoices.listInvoiceAttachments(id)).map((a) => a.id)).toEqual([anhang.id]);

    const again = await upload(t, id, pdf("Prüfbericht"), "anderer Name.pdf");
    expect(again.status).toBe(200);
    expect(again.json!.id).toBe(anhang.id);
    expect(again.json!.filename).toBe("Prüfbericht 2026-09.pdf");

    const second = await upload(t, id, pdf("Stundenzettel"), "Stundenzettel");
    expect(second.status).toBe(201);
    expect(second.json!.filename).toBe("Stundenzettel.pdf");

    const listed = await list(t, id);
    expect(listed.status).toBe(200);
    expect(schemas.invoiceAttachmentListSchema.parse(listed.json).data.map((a) => a.filename)).toEqual(["Prüfbericht 2026-09.pdf", "Stundenzettel.pdf"]);

    const [audit] = await sql`select actor from audit_log where table_name = 'invoice_attachments' and action = 'INSERT' order by seq limit 1`;
    expect(audit!.actor).toBe(`api:${(await mcp.listMcpTokens())[0]!.id}:Wartungssoftware`);
    const calls = await mcp.recentMcpCalls();
    expect(calls.map((c) => c.tool)).toContain("POST /rechnungen/{id}/anhaenge");
  });

  it("lehnt andere Formate, leere und zu große Dateien, fehlende und unbekannte Felder ab", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);

    const png = await upload(t, id, PNG, "foto.pdf");
    expect(png.status).toBe(415);
    expect(png.json!.error).toMatchObject({ code: "unsupported_media_type", message: expect.stringMatching(/nur PDF/) });
    const empty = await upload(t, id, new Uint8Array());
    expect(empty.status).toBe(400);
    expect(empty.json!.error).toMatchObject({ code: "validation_failed", message: expect.stringMatching(/leer/) });
    const { MAX_DOCUMENT_SIZE } = await import("../belege/index.ts");
    const big = new Uint8Array(MAX_DOCUMENT_SIZE + 1);
    big.set(pdf("groß"));
    const tooBig = await upload(t, id, big);
    expect(tooBig.status).toBe(413);
    expect(tooBig.json!.error!.message).toMatch(/20 MB/);
    const missing = await upload(t, id, null, undefined, { note: "ohne Datei" });
    expect(missing.status).toBe(400);
    expect((await upload(t, id, null)).json!.error).toMatchObject({ code: "validation_failed" });
    expect((await upload(t, id, pdf("x"), "x.pdf", { kategorie: "Prüfbericht" })).status).toBe(400);
    const json = await send(t, "POST", `/rechnungen/${id}/anhaenge`, { body: JSON.stringify({ datei: "x" }), headers: { "Content-Type": "application/json" } });
    expect(json.status).toBe(415);
    expect(await invoices.listInvoiceAttachments(id)).toEqual([]);
  });

  it("höchstens zehn Anhänge je Rechnung: der elfte 422", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);
    for (let i = 0; i < 10; i++) expect((await upload(t, id, pdf(`Bericht ${i}`), `Bericht ${i}.pdf`)).status).toBe(201);
    const eleventh = await upload(t, id, pdf("Bericht 10"));
    expect(eleventh.status).toBe(422);
    expect(eleventh.json!.error!.message).toMatch(/Höchstens 10 Anhänge je Rechnung/);
  });

  it("festgeschrieben: Anhängen und Entfernen 409, Lesen geht weiter", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);
    const anhangId = String((await upload(t, id, pdf("vorher"))).json!.id);
    await invoices.finalizeInvoice(actor, id, kleinunternehmerStand);

    const add = await upload(t, id, pdf("nachher"));
    expect(add.status).toBe(409);
    expect(add.json!.error!.message).toMatch(/festgeschrieben/);
    expect((await send(t, "DELETE", `/rechnungen/${id}/anhaenge/${anhangId}`)).status).toBe(409);
    const listed = await list(t, id);
    expect(listed.status).toBe(200);
    expect(listed.json!.data!.map((a) => a.id)).toEqual([anhangId]);
  });

  it("entfernt einen Anhang; unbekannte Rechnung oder ein Anhang einer anderen Rechnung 404", async () => {
    const first = await draft();
    const other = await draft();
    const t = await token(["rechnungen:entwuerfe"]);
    const anhangId = String((await upload(t, first.id, pdf("eins"))).json!.id);
    const fremd = String((await upload(t, other.id, pdf("zwei"))).json!.id);

    const wrongOwner = await send(t, "DELETE", `/rechnungen/${first.id}/anhaenge/${fremd}`);
    expect(wrongOwner.status).toBe(404);
    expect(wrongOwner.json!.error!.message).toMatch(/Anhang nicht gefunden/);
    expect((await invoices.listInvoiceAttachments(other.id)).map((a) => a.id)).toEqual([fremd]);

    const unknown = crypto.randomUUID();
    expect((await list(t, unknown)).status).toBe(404);
    expect((await upload(t, unknown, pdf("drei"))).status).toBe(404);
    expect((await send(t, "DELETE", `/rechnungen/${unknown}/anhaenge/${anhangId}`)).status).toBe(404);

    expect((await send(t, "DELETE", `/rechnungen/${first.id}/anhaenge/${anhangId}`)).status).toBe(204);
    expect((await list(t, first.id)).json!.data).toEqual([]);
    expect((await send(t, "DELETE", `/rechnungen/${first.id}/anhaenge/${anhangId}`)).status).toBe(404);
  });

  it("leerer Dateiname: Anhang.pdf, auch in der Meldung zu einer leeren Datei", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);
    const result = await upload(t, id, pdf("ohne Namen"), "");
    expect(result.status, JSON.stringify(result.json)).toBe(201);
    expect(result.json!.filename).toBe("Anhang.pdf");
    const leer = await upload(t, id, new Uint8Array(), "");
    expect(leer.status).toBe(400);
    expect(leer.json!.error!.message).toBe("Anhang.pdf: Die Datei ist leer.");
  });

  it("JSON statt Multipart: die Meldung nennt nur das Feld datei", async () => {
    const { id } = await draft();
    const t = await token(["rechnungen:entwuerfe"]);
    const json = await send(t, "POST", `/rechnungen/${id}/anhaenge`, { body: "{}", headers: { "Content-Type": "application/json" } });
    expect(json.status).toBe(415);
    expect(json.json!.error!.message).toBe("Body bitte als multipart/form-data mit der Datei im Feld datei, z. B. curl -F datei=@rechnung.pdf.");
  });

  describe("Rennen mit dem Festschreiben und einem zweiten Aufruf", () => {
    /** Wartet, bis so viele Verbindungen dieser Datenbank auf eine Sperre warten */
    async function waiting(count: number) {
      const watch = postgres(testDatabaseUrl!, { max: 1, onnotice: () => {} });
      try {
        for (let i = 0; i < 200; i++) {
          const [row] = await watch`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
          if (row!.n >= count) return;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`keine ${count} wartenden Verbindungen`);
      } finally {
        await watch.end();
      }
    }

    /** Hält die Zeilensperre der Rechnung in einer eigenen Verbindung, bis die zurückgegebene Funktion sie löst (mehrfach aufrufbar) */
    async function holdInvoiceLock(id: string) {
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let locked!: () => void;
      const isLocked = new Promise<void>((r) => (locked = r));
      const holderSql = postgres(testDatabaseUrl!, { max: 1, onnotice: () => {} });
      const holder = holderSql.begin(async (tx) => {
        await tx`select id from invoices where id = ${id} for update`;
        locked();
        await held;
      });
      await isLocked;
      let ended: Promise<void> | undefined;
      return () => {
        ended ??= (async () => {
          release();
          await holder;
          await holderSql.end();
        })();
        return ended;
      };
    }

    it("festgeschrieben zwischen Prüfung und Sperre des Entwurfs: 409 wie dokumentiert, nicht 422", async () => {
      const { id } = await draft();
      const t = await token(["rechnungen:entwuerfe"]);
      const release = await holdInvoiceLock(id);
      try {
        const finalizing = invoices.finalizeInvoice(actor, id, kleinunternehmerStand);
        await waiting(1);
        // Die Prüfung im Handler sieht noch den Entwurf, dann wartet addInvoiceAttachment auf die Sperre
        const uploading = upload(t, id, pdf("im Rennen"));
        await waiting(2);
        await release();
        await finalizing;
        const result = await uploading;
        expect(result.status, JSON.stringify(result.json)).toBe(409);
        expect(await invoices.listInvoiceAttachments(id)).toEqual([]);
      } finally {
        // Scheitert das Warten, bliebe die Sperre sonst offen und das Leeren vor dem nächsten Test hinge
        await release();
      }
    }, 30_000);

    it("derselbe Anhang zweimal gleichzeitig entfernt: einmal 204, einmal 404", async () => {
      const { id } = await draft();
      const t = await token(["rechnungen:entwuerfe"]);
      const anhangId = String((await upload(t, id, pdf("doppelt"))).json!.id);
      const release = await holdInvoiceLock(id);
      try {
        const first = send(t, "DELETE", `/rechnungen/${id}/anhaenge/${anhangId}`);
        await waiting(1);
        const second = send(t, "DELETE", `/rechnungen/${id}/anhaenge/${anhangId}`);
        await waiting(2);
        await release();
        const results = [await first, await second];
        expect(results.map((r) => r.status).sort()).toEqual([204, 404]);
      } finally {
        await release();
      }
    }, 30_000);

    it("Anhang zwischen Speichern und erneutem Lesen entfernt: 404, kein 500", async () => {
      const { id } = await draft();
      const t = await token(["rechnungen:entwuerfe"]);
      const auditSql = postgres(testDatabaseUrl!, { max: 1, onnotice: () => {} });
      const removerSql = postgres(testDatabaseUrl!, { max: 1, onnotice: () => {} });
      let releaseAudit!: () => void;
      const auditHeld = new Promise<void>((r) => (releaseAudit = r));
      let auditLocked!: () => void;
      const isAuditLocked = new Promise<void>((r) => (auditLocked = r));
      const auditHolder = auditSql.begin(async (tx) => {
        await tx`lock table audit_log in share mode`;
        auditLocked();
        await auditHeld;
      });
      try {
        await isAuditLocked;
        // Der Upload fügt die Zeile ein und wartet dann im Audit-Trigger auf die gehaltene Tabelle
        const uploading = upload(t, id, pdf("gleich wieder weg"));
        await waiting(1);
        // Die zweite Verbindung will die Tabelle exklusiv und kommt direkt nach dem Commit des Uploads dran
        const removing = removerSql.begin(async (tx) => {
          await tx`select set_config('haben.actor', 'test:zweite-anfrage', true)`;
          await tx`lock table invoice_attachments in access exclusive mode`;
          await tx`delete from invoice_attachments where invoice_id = ${id}`;
        });
        await waiting(2);
        releaseAudit();
        await auditHolder;
        await removing;
        const result = await uploading;
        expect(result.status, JSON.stringify(result.json)).toBe(404);
        expect(result.json!.error!.message).toBe("Anhang nicht gefunden.");
      } finally {
        releaseAudit();
        await auditHolder.catch(() => {});
        await auditSql.end();
        await removerSql.end();
      }
    }, 30_000);
  });
});
