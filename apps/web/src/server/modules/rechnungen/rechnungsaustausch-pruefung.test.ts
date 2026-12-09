import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";
import type { DraftInput } from "./draft-schema.ts";

describe.skipIf(!testDatabaseUrl)("Rechnungsaustausch: Bezug und Festschreibung (Postgres)", () => {
  let sql: postgres.Sql;
  let invoices: typeof import("./index.ts");
  let contactId: string;
  const actor = "rechnungsaustausch-pruefung";

  beforeAll(async () => {
    sql = await setupTestDb();
    invoices = await import("./index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate seals, audit_log, company, invoices, invoice_number_counters, contacts, journal_entries, cost_centers cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, bundesland, iban, kontenrahmen, versteuerung)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '0941 1',
        '198/113/10010', 'BY', 'DE89370400440532013000', 'SKR03', 'soll')`;
    const contacts = await import("../stammdaten/index.ts");
    contactId = (
      await contacts.createContact(actor, {
        kundennummer: "",
        name: "Nordwerk Software GmbH",
        strasse: "Hafenstraße 5",
        plz: "20457",
        ort: "Hamburg",
        land: "DE",
        email: "rechnung@nordwerk.example",
        ustId: "",
        iban: "",
        leitwegId: "",
        defaultFormat: null,
      })
    ).id;
  });

  function input(issueDate: string, replacements: Partial<DraftInput> = {}): DraftInput {
    return {
      contactId,
      issueDate,
      serviceFrom: null,
      serviceTo: null,
      paymentTermDays: 14,
      format: "zugferd",
      note: "",
      lines: [{ description: "Beratung", quantity: 1000, unit: "Psch.", unitPrice: 100_000, taxRate: 1900 }],
      ...replacements,
    };
  }

  async function original() {
    const draft = await invoices.createDraft(actor, input("2026-10-05"));
    return invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
  }

  it("speichert getrennte Kostenstellen an den Rechnungspositionen (#2521)", async () => {
    const { createCostCenter } = await import("../kostenstellen/index.ts");
    const projekt = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT", name: "Projekt" });
    const standort = await createCostCenter(actor, { dimension: "kost2", code: "NORD", name: "Standort Nord" });
    const eingabe = input("2026-10-05");
    const position = eingabe.lines[0]!;
    const lines = [
      { ...position, description: "Beratung", unitPrice: 6_000, kost1Id: projekt },
      { ...position, description: "Einrichtung", unitPrice: 4_000, kost2Id: standort },
    ];
    const draft = await invoices.createDraft(actor, { ...eingabe, lines });
    expect((await invoices.getInvoice(draft.id))?.lines).toMatchObject([
      { description: "Beratung", kost1Id: projekt, kost2Id: null },
      { description: "Einrichtung", kost1Id: null, kost2Id: standort },
    ]);
  });

  it.each(["ist", "soll"] as const)("bucht rabattierte Erlöspositionen nach Kostenstelle (%s, #2521)", async (versteuerung) => {
    await sql`update company set versteuerung = ${versteuerung} where id = 1`;
    const { createCostCenter } = await import("../kostenstellen/index.ts");
    const projekt = await createCostCenter(actor, { dimension: "kost1", code: "BERATUNG", name: "Beratung" });
    const standort = await createCostCenter(actor, { dimension: "kost2", code: "NORD", name: "Standort Nord" });
    const eingabe = input("2026-10-05");
    const position = eingabe.lines[0]!;
    const draft = await invoices.createDraft(actor, {
      ...eingabe,
      discount: { kind: "betrag", value: 100 },
      lines: [
        { ...position, unitPrice: 6_000, kost1Id: projekt },
        { ...position, unitPrice: 4_000, kost2Id: standort },
      ],
    });
    const rechnung = await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    const zeilen = await sql`select l.account, l.debit, l.credit, l.kost1, l.kost2 from journal_lines l
      join journal_entries e on e.id = l.entry_id where e.source_id = ${rechnung.id} order by l.account, l.credit`;
    expect(zeilen).toEqual([
      { account: "1400", debit: 11_781, credit: 0, kost1: null, kost2: null },
      { account: versteuerung === "ist" ? "1766" : "1776", debit: 0, credit: 1_881, kost1: null, kost2: null },
      { account: "8400", debit: 0, credit: 3_960, kost1: null, kost2: "NORD" },
      { account: "8400", debit: 0, credit: 5_940, kost1: "BERATUNG", kost2: null },
    ]);
  });

  it("prüft die Dimension und schützt archivierte Zuordnungen beim Ändern (#2521)", async () => {
    const { createCostCenter, setCostCenterArchived } = await import("../kostenstellen/index.ts");
    const projekt = await createCostCenter(actor, { dimension: "kost1", code: "ENTWURF", name: "Projekt" });
    const eingabe = input("2026-10-05");
    const mit = { ...eingabe, lines: [{ ...eingabe.lines[0]!, kost1Id: projekt }] };
    const falsch = { ...eingabe, lines: [{ ...eingabe.lines[0]!, kost2Id: projekt }] };
    await expect(invoices.createDraft(actor, falsch)).rejects.toThrow("gehört zu KOST1");

    const draft = await invoices.createDraft(actor, mit);
    await setCostCenterArchived(actor, projekt, true);
    await expect(invoices.createDraft(actor, mit)).rejects.toThrow("ist archiviert");
    await invoices.updateDraft(actor, draft.id, { ...mit, note: "Aktualisiert" });
    await invoices.updateDraft(actor, draft.id, { ...eingabe, note: "REST" }, { apiPositionen: "beibehalten" });
    await expect(invoices.updateDraft(actor, draft.id, eingabe, { apiPositionen: "ersetzen" })).rejects.toThrow("REST-API");
    expect((await invoices.getInvoice(draft.id))?.lines).toMatchObject([{ kost1Id: projekt, kost2Id: null }]);
  });

  it("behält den Bezug bei normalen Änderungen und entfernt ihn bei ausdrücklichem Abwählen", async () => {
    const source = await original();
    const draft = await invoices.createDraft(actor, input("2026-12-15", { replacesInvoiceId: source.id }));
    expect(draft.replacesInvoiceId).toBe(source.id);

    const saved = await invoices.updateDraft(actor, draft.id, input("2026-12-15", { note: "Aktualisierte Anschrift" }));
    expect(saved.replacesInvoiceId).toBe(source.id);

    const cleared = await invoices.updateDraft(actor, draft.id, input("2026-12-15", { replacesInvoiceId: null }));
    expect(cleared.replacesInvoiceId).toBeNull();
  });

  it("lehnt den Ersatz ohne Storno, vor dem Stornodatum oder mit anderen Beträgen ab", async () => {
    const source = await original();
    const draft = await invoices.createDraft(actor, input("2026-12-05", { replacesInvoiceId: source.id }));
    await expect(invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand)).rejects.toThrow(/zuerst storniert/);

    await invoices.cancelInvoice(actor, source.id, "2026-12-10");
    await expect(invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand)).rejects.toThrow(/vor dem Storno/);

    const issueDate = "2026-12-15";
    const changed = input(issueDate);
    await invoices.updateDraft(actor, draft.id, { ...changed, lines: [{ ...changed.lines[0]!, unitPrice: 99_900 }] });
    await expect(invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand)).rejects.toThrow(/Beträge je Steuersatz/);
    expect((await invoices.getInvoice(draft.id))?.invoice).toMatchObject({ status: "draft", number: null, lockedAt: null });
  });

  it("versiegelt den Ersatzbezug und übernimmt den bisherigen Leistungstag", async () => {
    const source = await original();
    await invoices.cancelInvoice(actor, source.id, "2026-12-10");
    const draft = await invoices.createDraft(actor, input("2026-12-15", { replacesInvoiceId: source.id }));
    const duplicate = await invoices.createDraft(actor, input("2026-12-15", { replacesInvoiceId: source.id }));

    const saved = await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    expect(saved).toMatchObject({ serviceDate: source.serviceDate, replacesInvoiceId: source.id, advanceAccounting: source.advanceAccounting });
    expect(
      await sql`select columns -> 'invoices' ? 'replaces_invoice_id' as included from seals where table_name = 'invoices' and row_id = ${saved.id}`,
    ).toEqual([{ included: true }]);
    await expect(invoices.finalizeInvoice(actor, duplicate.id, kleinunternehmerStand)).rejects.toThrow(/bereits ersetzt/);
    await expect(invoices.updateDraft(actor, saved.id, input("2026-12-15", { replacesInvoiceId: null }))).rejects.toThrow();
    expect(await sql`select * from haben_integrity_problems(100)`).toEqual([]);
  });

  it("Nachfolgerechnung mit rückdatierter Zahlung mindert den offenen Posten am Stichtag", async () => {
    const source = await original();
    expect(source.advanceAccounting).toBeNull();
    await invoices.cancelInvoice(actor, source.id, "2026-11-10");
    const draft = await invoices.createDraft(actor, input("2026-12-15", { replacesInvoiceId: source.id }));
    const replacement = await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    const { openPositions } = await import("../auswertungen/index.ts");
    const { createCashInvoiceEntry } = await import("../bank/index.ts");
    const cutoff = "2026-11-30";
    expect((await openPositions(cutoff, { bis: cutoff })).receivablesTotal).toBe(119_000);

    await createCashInvoiceEntry(actor, { invoiceId: replacement.id, date: "2026-11-20", amount: 119_000 }, "2026-12-15");
    const [row] = await sql`select coalesce(sum(l.debit-l.credit),0)::int as saldo
      from journal_entries e join journal_lines l on l.entry_id=e.id where e.date <= ${cutoff} and l.account = '1400'`;
    expect(row?.saldo).toBe(0);
    expect((await openPositions(cutoff, { bis: cutoff })).receivablesTotal).toBe(0);
  });
});
