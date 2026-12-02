import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";

/*
 * Stundennachweis als Anhang (#417, Teil 3): Eine Rechnung aus „Abrechnen“ bekommt beim Festschreiben das PDF ihrer
 * Leistungseinträge als Anhang, mit der Rechnung gesperrt; ob er mitgeht, wählt man beim Versand. Die E-Rechnung bleibt
 * unverändert. Alle Daten sind erfunden.
 */

describe.skipIf(!testDatabaseUrl)("Stundennachweis als Anhang (Postgres, #417)", () => {
  let sql: postgres.Sql;
  let entries: typeof import("../leistungen/service-entries.ts");
  let abrechnen: typeof import("../leistungen/abrechnen.ts");
  let invoices: typeof import("./index.ts");
  let attachments: typeof import("./attachments.ts");
  let contacts: typeof import("../stammdaten/contacts.ts");
  const actor = "test-user";
  const heute = "2026-04-01";
  let kunde: string;

  beforeAll(async () => {
    sql = await setupTestDb();
    entries = await import("../leistungen/service-entries.ts");
    abrechnen = await import("../leistungen/abrechnen.ts");
    invoices = await import("./index.ts");
    attachments = await import("./attachments.ts");
    contacts = await import("../stammdaten/contacts.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate service_entries, invoice_attachments, journal_lines, journal_entries, invoice_lines, invoices,
      invoice_number_counters, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, ust_id, bundesland, iban, bic, bank)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'DE123456789', 'BY',
              'DE89370400440532013000', 'COBADEFFXXX', 'Commerzbank')`;
    const { id } = await contacts.createContact(actor, {
      kundennummer: "",
      name: "Nordwerk Software GmbH",
      strasse: "Hafenstraße 5",
      plz: "20457",
      ort: "Hamburg",
      land: "DE",
      email: "buchhaltung@example.com",
      ustId: "",
      iban: "",
      leitwegId: "",
      defaultFormat: null,
    });
    await sql`update contacts set hourly_rate_cents = 9500 where id = ${id}`;
    kunde = id;
  });

  /** Zwei Einträge zu 95 €, abgerechnet zu einem Entwurf; liefert dessen ID. Abrechenbar 90 + 100 = 190 Minuten */
  async function entwurfAusLeistungen(): Promise<string> {
    await entries.createServiceEntry(actor, { contactId: kunde, workedOn: "2026-03-02", minutes: 90, description: "Konzept Datenmodell" });
    // Abrechenbar weniger als erfasst: Nachweis und Abgleich zählen wie die Position die abrechenbare Dauer
    await entries.createServiceEntry(actor, { contactId: kunde, workedOn: "2026-03-03", minutes: 150, billableMinutes: 100, description: "Umsetzung Import" });
    const offen = (await entries.listServiceEntries({ contactId: kunde, status: "offen" })).map((e) => e.id);
    return (await abrechnen.billServiceEntries(actor, { contactId: kunde, entryIds: offen }, heute)).invoiceId;
  }

  it("hängt beim Festschreiben den Stundennachweis als PDF an; er ist mit der Rechnung gesperrt, die E-Rechnung bleibt ohne Anlage", async () => {
    const id = await entwurfAusLeistungen();
    expect(await attachments.listInvoiceAttachments(id)).toEqual([]);
    const final = await invoices.finalizeInvoice(actor, id, kleinunternehmerStand);
    const [anhang, ...weitere] = await attachments.listInvoiceAttachments(id);
    expect(weitere).toEqual([]);
    expect(anhang!.filename).toBe(`Stundennachweis-${final.number}.pdf`);
    const datei = await attachments.loadInvoiceAttachment(anhang!.id);
    expect(datei?.mimeType).toBe("application/pdf");
    expect(datei!.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    await expect(attachments.removeInvoiceAttachment(actor, id, anhang!.id)).rejects.toThrow();
    const [zeile] = await sql`select xml from invoices where id = ${id}`;
    expect(zeile!.xml).not.toContain("AdditionalReferencedDocument");
  });

  it("beim Versand wählbar wie jeder andere Anhang", async () => {
    const id = await entwurfAusLeistungen();
    await invoices.finalizeInvoice(actor, id, kleinunternehmerStand);
    const [anhang] = await attachments.listInvoiceAttachments(id);
    expect((await attachments.attachmentsForMail(id, [anhang!.id])).map((a) => [a.filename, a.contentType])).toEqual([[anhang!.filename, "application/pdf"]]);
    expect(await attachments.attachmentsForMail(id, [])).toEqual([]);
  });

  it("eine Rechnung ohne Leistungseinträge bekommt keinen Nachweis", async () => {
    const draft = await invoices.createDraft(actor, {
      ...(await invoices.newDraftDefaults(heute)),
      contactId: kunde,
      lines: [{ description: "Beratung", quantity: 1000, unit: "Std.", unitPrice: 9500, taxRate: 0 }],
    });
    await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    expect(await attachments.listInvoiceAttachments(draft.id)).toEqual([]);
  });

  it("widersprechen die Positionen den Leistungen, lässt sich nicht festschreiben, bis sie wieder passen", async () => {
    const id = await entwurfAusLeistungen();
    // 190 Minuten sind 3,167 Std.; in der Position von Hand auf 3 Std. gesetzt
    await sql`update invoice_lines set quantity = 3000 where invoice_id = ${id} and unit = 'Std.'`;
    const meldung = /Stundennachweis passt nicht zu den Positionen: 3,167 Std\. zu 95,00\s€ in den Leistungen, 3 Std\. auf der Rechnung/;
    expect((await invoices.finalizeIssues(id)).join(" ")).toMatch(meldung);
    await expect(invoices.finalizeInvoice(actor, id, kleinunternehmerStand)).rejects.toThrow(meldung);
    expect(await attachments.listInvoiceAttachments(id)).toEqual([]);
    await sql`update invoice_lines set quantity = 3167 where invoice_id = ${id} and unit = 'Std.'`;
    expect((await invoices.finalizeInvoice(actor, id, kleinunternehmerStand)).status).toBe("final");
  });

  it("ist kein Platz mehr für einen weiteren Anhang, sagt das Festschreiben es vorher", async () => {
    const id = await entwurfAusLeistungen();
    for (let i = 0; i < 10; i++) {
      const pdf = Buffer.from(`%PDF-1.4\n% Anhang ${i}\n%%EOF\n`);
      await attachments.addInvoiceAttachment(actor, id, { filename: `anhang-${i}.pdf`, bytes: pdf });
    }
    expect((await invoices.finalizeIssues(id)).join(" ")).toMatch(/Für den Stundennachweis ist kein Platz: höchstens 10 Anhänge je Rechnung/);
  });

  it("ohne Leistungseinträge braucht es keinen Platz: zehn Anhänge von Hand hindern das Festschreiben nicht", async () => {
    const draft = await invoices.createDraft(actor, {
      ...(await invoices.newDraftDefaults(heute)),
      contactId: kunde,
      lines: [{ description: "Beratung", quantity: 1000, unit: "Std.", unitPrice: 9500, taxRate: 0 }],
    });
    for (let i = 0; i < 10; i++) {
      const pdf = Buffer.from(`%PDF-1.4\n% Anhang ${i}\n%%EOF\n`);
      await attachments.addInvoiceAttachment(actor, draft.id, { filename: `anhang-${i}.pdf`, bytes: pdf });
    }
    expect(await invoices.finalizeIssues(draft.id)).toEqual([]);
    expect((await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand)).status).toBe("final");
    expect(await attachments.listInvoiceAttachments(draft.id)).toHaveLength(10);
  });

  it("in der Sprache der Rechnung: ein Kunde mit Englisch bekommt den Timesheet", async () => {
    // Abrechnen übernimmt die Sprache des Kontakts in den Entwurf, der Nachweis die der Rechnung
    await sql`update contacts set language = 'en' where id = ${kunde}`;
    const id = await entwurfAusLeistungen();
    const final = await invoices.finalizeInvoice(actor, id, kleinunternehmerStand);
    expect(final.language).toBe("en");
    expect((await attachments.listInvoiceAttachments(id)).map((a) => a.filename)).toEqual([`Timesheet-${final.number}.pdf`]);
  });

  it("eine Korrektur übernimmt den Nachweis der Rechnung und legt beim Festschreiben keinen zweiten an", async () => {
    const id = await entwurfAusLeistungen();
    await invoices.finalizeInvoice(actor, id, kleinunternehmerStand);
    const [nachweis] = await attachments.listInvoiceAttachments(id);
    const korrektur = await invoices.createCorrection(actor, id, heute);
    expect((await attachments.listInvoiceAttachments(korrektur.id)).map((a) => a.sha256)).toEqual([nachweis!.sha256]);
    // Teilkorrektur: Über den ganzen, unbezahlten Betrag wäre sie ein Storno (correction-checks.ts)
    await sql`update invoice_lines set quantity = quantity / 2 where invoice_id = ${korrektur.id}`;
    await invoices.finalizeInvoice(actor, korrektur.id, kleinunternehmerStand);
    expect((await attachments.listInvoiceAttachments(korrektur.id)).map((a) => a.sha256)).toEqual([nachweis!.sha256]);
  });
});
