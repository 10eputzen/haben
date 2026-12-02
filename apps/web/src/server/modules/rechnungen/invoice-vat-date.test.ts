import { parseDatevBuchungsstapel } from "@haben/import";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";

describe.skipIf(!testDatabaseUrl)("Neue Teilleistung: Steuerzeitpunkt und Verfahrenswechsel (Postgres)", () => {
  let sql: postgres.Sql;
  let invoices: typeof import("./index.ts");
  let contacts: typeof import("../stammdaten/index.ts");
  let guard: typeof import("../auswertungen/settings-guard.ts");
  let bank: typeof import("../bank/index.ts");
  let vat: typeof import("../umsatzsteuer/index.ts");
  let reports: typeof import("../auswertungen/index.ts");
  let contactId: string;
  const actor = "teilleistung-test";

  beforeAll(async () => {
    sql = await setupTestDb();
    invoices = await import("./index.ts");
    contacts = await import("../stammdaten/index.ts");
    guard = await import("../auswertungen/settings-guard.ts");
    bank = await import("../bank/index.ts");
    vat = await import("../umsatzsteuer/index.ts");
    reports = await import("../auswertungen/index.ts");
  });
  afterAll(async () => {
    await sql?.end();
  });
  beforeEach(async () => {
    await leeren(sql)`truncate seals, audit_log, company, invoices, invoice_number_counters, contacts, journal_entries, cash_entries cascade`;
    await sql`insert into company (id,name,strasse,plz,ort,email,telefon,steuernummer,ust_id,bundesland,iban,versteuerung)
      values (1,'Testfirma','Musterstraße 1','93047','Regensburg','rechnung@example.com','0941 1','198/113/10010',
      'DE123456789','BY','DE89370400440532013000','soll')`;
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

  const input = () => ({
    contactId,
    issueDate: "2026-12-01",
    serviceFrom: "2026-11-05",
    serviceTo: null,
    paymentTermDays: 14,
    format: "zugferd" as const,
    note: "",
    variant: "abschlag" as const,
    advanceType: "teilleistung" as const,
    lines: [{ description: "Teilleistung", quantity: 1000, unit: "Psch." as const, unitPrice: 30_000, taxRate: 1900 as const }],
  });

  it("bucht eine erbrachte Teilleistung samt Storno mit beiden Kostenstellen", async () => {
    const { createCostCenter, setCostCenterArchived } = await import("../kostenstellen/index.ts");
    await leeren(sql)`truncate cost_centers cascade`;
    await sql`update company set datev_berater_nr = '12345', datev_mandant_nr = '10001'`;
    const kost1Id = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT", name: "Projekt" });
    const kost2Id = await createCostCenter(actor, { dimension: "kost2", code: "ORT", name: "Standort" });
    const data = input();
    const draft = await invoices.createDraft(actor, { ...data, lines: [{ ...data.lines[0]!, kost1Id, kost2Id }] });
    const finalized = await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    await setCostCenterArchived(actor, kost1Id, true);
    await invoices.cancelInvoice(actor, finalized.id, "2026-12-15");
    expect(
      await sql`select e.date::text, l.debit, l.credit from journal_entries e join journal_lines l on l.entry_id = e.id
      where l.kost1 = 'PROJEKT' and l.kost2 = 'ORT' order by e.date`,
    ).toEqual([
      { date: "2026-11-05", debit: 0, credit: 30_000 },
      { date: "2026-12-15", debit: 30_000, credit: 0 },
    ]);
    const exportiert = parseDatevBuchungsstapel((await reports.datevExport(2026)).bytes).bookings;
    expect(exportiert.filter(({ costCenter1, costCenter2 }) => costCenter1 === "PROJEKT" && costCenter2 === "ORT")).toHaveLength(2);
  });

  it("zieht eine erbrachte Teilleistung in der Schlussrechnung je Kostenstelle ab und storniert nur den Schlussrest", async () => {
    const { createCostCenter, setCostCenterArchived } = await import("../kostenstellen/index.ts");
    await leeren(sql)`truncate cost_centers cascade`;
    await sql`update company set datev_berater_nr = '12345', datev_mandant_nr = '10001'`;
    const a = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_A", name: "Projekt A" });
    const b = await createCostCenter(actor, { dimension: "kost2", code: "PROJEKT_B", name: "Projekt B" });
    const data = input();
    const position = data.lines[0]!;
    const teil = await invoices.createDraft(actor, {
      ...data,
      lines: [
        { ...position, unitPrice: 12_000, kost1Id: a },
        { ...position, unitPrice: 18_000, kost2Id: b },
      ],
    });
    await invoices.finalizeInvoice(actor, teil.id, kleinunternehmerStand);
    const schlussInput = {
      ...data,
      issueDate: "2026-12-10",
      serviceFrom: "2026-12-10",
      variant: "schluss" as const,
      advanceType: null,
      deducts: [teil.id],
      lines: [
        { ...position, description: "Gesamtleistung A", unitPrice: 60_000, kost1Id: a },
        { ...position, description: "Gesamtleistung B", unitPrice: 40_000, kost2Id: b },
      ],
    };
    const unpassend = await invoices.createDraft(actor, { ...schlussInput, lines: [{ ...position, unitPrice: 100_000, kost1Id: a }] });
    await expect(invoices.finalizeInvoice(actor, unpassend.id, kleinunternehmerStand)).rejects.toThrow(/Der Abzug übersteigt den Betrag einer Kostenstelle/);
    expect((await invoices.getInvoice(unpassend.id))?.invoice).toMatchObject({ status: "draft", number: null });
    const schluss = await invoices.createDraft(actor, schlussInput);
    expect(await invoices.finalizeInvoice(actor, schluss.id, kleinunternehmerStand)).toMatchObject({ net: 70_000, tax: 13_300, gross: 83_300 });
    expect((await invoices.getInvoice(schluss.id))?.lines).toHaveLength(3);
    const erloese = (id: string) => sql`select l.credit - l.debit as betrag, l.kost1, l.kost2 from journal_entries e join journal_lines l on l.entry_id = e.id
      where e.source_id = ${id} and (l.kost1 is not null or l.kost2 is not null) order by l.kost1 nulls last`;
    const rest = [
      { betrag: 48_000, kost1: "PROJEKT_A", kost2: null },
      { betrag: 22_000, kost1: null, kost2: "PROJEKT_B" },
    ];
    expect(await erloese(schluss.id)).toEqual(rest);
    const exportiert = parseDatevBuchungsstapel((await reports.datevExport(2026)).bytes).bookings;
    expect(exportiert).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ costCenter1: "PROJEKT_A", amount: 48_000 }),
        expect.objectContaining({ costCenter2: "PROJEKT_B", amount: 22_000 }),
      ]),
    );

    const korrektur = await invoices.createCorrection(actor, schluss.id, "2026-12-11");
    await invoices.updateDraft(actor, korrektur.id, {
      ...schlussInput,
      issueDate: "2026-12-11",
      variant: null,
      deducts: [],
      lines: [
        { ...position, unitPrice: -12_000, kost1Id: a },
        { ...position, unitPrice: -19_000, kost2Id: b },
      ],
    });
    expect(await invoices.finalizeInvoice(actor, korrektur.id, kleinunternehmerStand)).toMatchObject({ gross: -1_190 });
    expect(await erloese(korrektur.id)).toEqual([{ betrag: -1_000, kost1: null, kost2: "PROJEKT_B" }]);
    await setCostCenterArchived(actor, a, true);
    const storno = await invoices.cancelInvoice(actor, schluss.id, "2026-12-15");
    expect(await erloese(storno.id)).toEqual(rest.map((r) => ({ ...r, betrag: -r.betrag })));
    const [korrekturstorno] = await sql`select id from invoices where corrects_id = ${korrektur.id} and kind = 'storno'`;
    expect(await erloese(korrekturstorno!.id)).toEqual([{ betrag: 1_000, kost1: null, kost2: "PROJEKT_B" }]);
    expect(await erloese(teil.id)).toEqual([
      { betrag: 12_000, kost1: "PROJEKT_A", kost2: null },
      { betrag: 18_000, kost1: null, kost2: "PROJEKT_B" },
    ]);
  });

  it.each([
    { brutto: 20_000, netto: 33_613, steuer: 6_387 },
    { brutto: 20_002, netto: 33_617, steuer: 6_387 },
  ])("verteilt die Bruttorundung auf den offenen Schlussrest ($brutto)", async ({ brutto, netto, steuer }) => {
    const { createCostCenter } = await import("../kostenstellen/index.ts");
    await leeren(sql)`truncate cost_centers cascade`;
    const a = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_A", name: "Projekt A" });
    const b = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_B", name: "Projekt B" });
    const c = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_C", name: "Projekt C" });
    const data = input();
    const position = data.lines[0]!;
    const teil = await invoices.createDraft(actor, {
      ...data,
      priceMode: "brutto",
      lines: [{ ...position, unitPrice: 119_000, kost1Id: a }],
    });
    expect(await invoices.finalizeInvoice(actor, teil.id, kleinunternehmerStand)).toMatchObject({ net: 100_000, tax: 19_000 });
    const schluss = await invoices.createDraft(actor, {
      ...data,
      issueDate: "2026-12-10",
      serviceFrom: "2026-12-10",
      variant: "schluss",
      advanceType: null,
      priceMode: "brutto",
      deducts: [teil.id],
      lines: [
        { ...position, description: "Vollständig abgerechnet", unitPrice: 119_000, kost1Id: a },
        { ...position, description: "Restleistung B", unitPrice: brutto, kost1Id: b },
        { ...position, description: "Restleistung C", unitPrice: brutto, kost1Id: c },
      ],
    });
    expect(await invoices.finalizeInvoice(actor, schluss.id, kleinunternehmerStand)).toMatchObject({ net: netto, tax: steuer, gross: 2 * brutto });
    const rows = await sql`select l.credit - l.debit as betrag, l.kost1 from journal_entries e join journal_lines l on l.entry_id = e.id
      where e.source_id = ${schluss.id} and l.kost1 is not null order by l.kost1`;
    expect(rows.map(({ kost1 }) => kost1)).toEqual(["PROJEKT_B", "PROJEKT_C"]);
    expect(rows.reduce((sum, { betrag }) => sum + betrag, 0)).toBe(netto);
    const storno = await invoices.cancelInvoice(actor, schluss.id, "2026-12-15");
    const gegengebucht = await sql`select l.debit - l.credit as betrag, l.kost1 from journal_entries e join journal_lines l on l.entry_id = e.id
      where e.source_id = ${storno.id} and l.kost1 is not null order by l.kost1`;
    expect(gegengebucht).toEqual(rows);
  });

  it("verrechnet den Bruttorundungscent der Teilleistung beim selben Projekt", async () => {
    const { createCostCenter } = await import("../kostenstellen/index.ts");
    await leeren(sql)`truncate cost_centers cascade`;
    const a = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_A", name: "Projekt A" });
    const b = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_B", name: "Projekt B" });
    const c = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT_C", name: "Projekt C" });
    const data = input();
    const position = data.lines[0]!;
    const abgeschlossen = [
      { ...position, description: "Vollständig abgerechnet A", unitPrice: 20_002, kost1Id: a },
      { ...position, description: "Vollständig abgerechnet B", unitPrice: 20_002, kost1Id: b },
    ];
    const teil = await invoices.createDraft(actor, { ...data, priceMode: "brutto", lines: abgeschlossen });
    expect(await invoices.finalizeInvoice(actor, teil.id, kleinunternehmerStand)).toMatchObject({ net: 33_617, tax: 6_387 });
    const schluss = await invoices.createDraft(actor, {
      ...data,
      issueDate: "2026-12-10",
      serviceFrom: "2026-12-10",
      variant: "schluss",
      advanceType: null,
      priceMode: "brutto",
      deducts: [teil.id],
      lines: [...abgeschlossen, { ...position, description: "Restleistung C", unitPrice: 50_000, kost1Id: c }],
    });
    expect(await invoices.finalizeInvoice(actor, schluss.id, kleinunternehmerStand)).toMatchObject({ net: 42_017, tax: 7_983, gross: 50_000 });
    expect(
      await sql`select l.credit - l.debit as betrag, l.kost1 from journal_entries e join journal_lines l on l.entry_id = e.id
      where e.source_id = ${schluss.id} and l.kost1 is not null order by l.kost1`,
    ).toEqual([{ betrag: 42_017, kost1: "PROJEKT_C" }]);
  });

  it.each(["ist", "soll"] as const)("Reverse-Charge-Teilleistung wird auch bei %s im Leistungsmonat gemeldet (§ 18b Satz 3 UStG)", async (mode) => {
    await sql`update company set versteuerung = ${mode}, kontenrahmen = ${mode === "ist" ? "SKR04" : "SKR03"}`;
    const foreign = await contacts.createContact(actor, {
      kundennummer: "",
      name: "Muster GmbH",
      strasse: "Testgasse 1",
      plz: "1010",
      ort: "Wien",
      land: "AT",
      email: "rechnung@firma.example",
      ustId: "ATU12345678",
      iban: "",
      leitwegId: "",
      defaultFormat: null,
    });
    const draft = await invoices.createDraft(actor, {
      ...input(),
      contactId: foreign.id,
      taxTreatment: "reverse_charge",
      lines: [{ description: "Erbrachte Teilleistung", quantity: 1000, unit: "Psch.", unitPrice: 30_000, taxRate: 0 }],
    });
    await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    expect(await vat.computeVatFigures({ year: 2026, month: 11 })).toMatchObject({ kz21: 30_000 });
    expect(await vat.computeVatFigures({ year: 2026, month: 12 })).toMatchObject({ kz21: 0 });
    for (const month of [11, 12]) expect((await reports.vatAbgleich({ year: 2026, month })).zeilen.filter((r) => r.journal !== r.quelle)).toEqual([]);
  });

  it.each([
    ["SKR03", "soll"],
    ["SKR04", "ist"],
  ] as const)("ZM-Auswahl enthält das Leistungsquartal einer EU-Teilleistung bei %s und %s", async (kontenrahmen, versteuerung) => {
    await sql`update company set versteuerung = ${versteuerung}, kontenrahmen = ${kontenrahmen}`;
    const foreign = await contacts.createContact(actor, {
      kundennummer: "",
      name: "Muster GmbH",
      strasse: "Testgasse 1",
      plz: "1010",
      ort: "Wien",
      land: "AT",
      email: "rechnung@firma.example",
      ustId: "ATU12345678",
      iban: "",
      leitwegId: "",
      defaultFormat: null,
    });
    const draft = await invoices.createDraft(actor, {
      ...input(),
      contactId: foreign.id,
      issueDate: "2026-04-01",
      serviceFrom: "2026-03-31",
      taxTreatment: "reverse_charge",
      lines: [{ description: "Erbrachte Teilleistung", quantity: 1000, unit: "Psch.", unitPrice: 30_000, taxRate: 0 }],
    });
    await invoices.finalizeInvoice(actor, draft.id, kleinunternehmerStand);
    expect(await vat.computeVatFigures({ year: 2026, month: 41 })).toMatchObject({ kz21: 30_000 });
    expect(await vat.zmQuartale()).toEqual([{ year: 2026, month: 41, sent: false }]);
  });

  it("eine unter Ist erbrachte Teilleistung bleibt nach dem Wechsel zu Soll bei Zahlung steuerpflichtig", async () => {
    await sql`update company set versteuerung = 'ist'`;
    const old = await invoices.finalizeInvoice(
      actor,
      (
        await invoices.createDraft(actor, {
          ...input(),
          variant: null,
          advanceType: null,
          issueDate: "2025-11-05",
          serviceFrom: "2025-11-05",
          lines: [{ description: "Frühere Leistung", quantity: 1000, unit: "Psch.", unitPrice: 10_000, taxRate: 1900 }],
        })
      ).id,
      kleinunternehmerStand,
    );
    await bank.createCashInvoiceEntry(actor, { invoiceId: old.id, date: "2025-11-05", amount: 11_900 }, "2025-11-05");
    await guard.saveCompany(actor, { ...(await contacts.loadCompany()), versteuerung: "soll" }, "2026-01-01");
    const invoice = await invoices.finalizeInvoice(
      actor,
      (await invoices.createDraft(actor, { ...input(), serviceFrom: "2025-11-20" })).id,
      kleinunternehmerStand,
    );
    expect(await vat.computeVatFigures({ year: 2025, month: 11 })).toMatchObject({ kz81: 10_000, tax81: 1_900 });
    expect(await vat.computeVatFigures({ year: 2026, month: 12 })).toMatchObject({ kz81: 0, tax81: 0 });
    await bank.createCashInvoiceEntry(actor, { invoiceId: invoice.id, date: "2027-01-12", amount: 35_700 }, "2027-01-12");
    expect(await vat.computeVatFigures({ year: 2027, month: 1 })).toMatchObject({ kz81: 30_000, tax81: 5_700 });
    expect((await reports.vatAbgleich({ year: 2027, month: 1 })).zeilen.filter((r) => r.journal !== r.quelle)).toEqual([]);
  });

  for (const previous of ["ist", "soll"] as const) {
    const next = previous === "ist" ? "soll" : "ist";
    it(`Anzahlung ${previous} → ${next}: Rücknahme der Vorjahreszahlung vor der Schlussleistung folgt dem neuen Leistungsjahr`, async () => {
      await sql`update company set versteuerung = ${previous}`;
      const advance = await invoices.finalizeInvoice(
        actor,
        (
          await invoices.createDraft(actor, {
            ...input(),
            advanceType: "anzahlung",
            issueDate: "2025-12-01",
            serviceFrom: null,
          })
        ).id,
        kleinunternehmerStand,
      );
      const payment = await bank.createCashInvoiceEntry(actor, { invoiceId: advance.id, date: "2025-12-12", amount: 35_700 }, "2025-12-12");
      // Erst vollständig bezahlt umstellen, wie es die echte Einstellungssperre verlangt. Die spätere Gegenzeile ist
      // ein normaler Schreibweg; keine manipulierte Firmenhistorie und keine übersprungene Sperre.
      await guard.saveCompany(actor, { ...(await contacts.loadCompany()), versteuerung: next }, "2026-01-01");
      await bank.reverseCashEntry(actor, payment.id, "2026-01-12");
      await invoices.finalizeInvoice(
        actor,
        (
          await invoices.createDraft(actor, {
            ...input(),
            advanceType: null,
            variant: "schluss",
            issueDate: "2026-01-20",
            serviceFrom: "2026-01-20",
            deducts: [advance.id],
            lines: [{ description: "Gesamtleistung", quantity: 1000, unit: "Psch.", unitPrice: 100_000, taxRate: 1900 }],
          })
        ).id,
        kleinunternehmerStand,
      );
      expect(await vat.computeVatFigures({ year: 2025, month: 12 })).toMatchObject({ kz81: 30_000, tax81: 5_700 });
      expect(await vat.computeVatFigures({ year: 2026, month: 1 })).toMatchObject(
        next === "soll" ? { kz81: 70_000, tax81: 13_300 } : { kz81: -30_000, tax81: -5_700 },
      );
      expect((await reports.vatAbgleich({ year: 2026, month: 1 })).zeilen.filter((r) => r.journal !== r.quelle)).toEqual([]);
    });

    it(`Schlussleistung im ${previous}-Vorjahr behält nach Wechsel zu ${next} ihren Steuerzeitpunkt`, async () => {
      await sql`update company set versteuerung = ${previous}`;
      const advance = await invoices.finalizeInvoice(
        actor,
        (
          await invoices.createDraft(actor, {
            ...input(),
            advanceType: "anzahlung",
            issueDate: "2025-12-01",
            serviceFrom: null,
          })
        ).id,
        kleinunternehmerStand,
      );
      await bank.createCashInvoiceEntry(actor, { invoiceId: advance.id, date: "2025-12-12", amount: 35_700 }, "2025-12-12");
      await guard.saveCompany(actor, { ...(await contacts.loadCompany()), versteuerung: next }, "2026-01-01");
      const final = await invoices.finalizeInvoice(
        actor,
        (
          await invoices.createDraft(actor, {
            ...input(),
            advanceType: null,
            variant: "schluss",
            issueDate: "2026-01-20",
            serviceFrom: "2025-12-20",
            deducts: [advance.id],
            lines: [{ description: "Gesamtleistung", quantity: 1000, unit: "Psch.", unitPrice: 100_000, taxRate: 1900 }],
          })
        ).id,
        kleinunternehmerStand,
      );
      expect(await vat.computeVatFigures({ year: 2025, month: 12 })).toMatchObject(
        previous === "soll" ? { kz81: 100_000, tax81: 19_000 } : { kz81: 30_000, tax81: 5_700 },
      );
      expect(await vat.computeVatFigures({ year: 2026, month: 1 })).toMatchObject({ kz81: 0, tax81: 0 });
      await bank.createCashInvoiceEntry(actor, { invoiceId: final.id, date: "2026-02-12", amount: 83_300 }, "2026-02-12");
      expect(await vat.computeVatFigures({ year: 2026, month: 2 })).toMatchObject(previous === "ist" ? { kz81: 70_000, tax81: 13_300 } : { kz81: 0, tax81: 0 });
      for (const month of [1, 2]) expect((await reports.vatAbgleich({ year: 2026, month })).zeilen.filter((r) => r.journal !== r.quelle)).toEqual([]);
    });
  }
});
