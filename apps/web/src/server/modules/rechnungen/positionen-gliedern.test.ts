import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";

/** Text eines PDFs mit pdftotext (poppler-utils), Leerraum zusammengefasst; ohne das Werkzeug null */
function pdfText(pdf: Uint8Array): string | null {
  const dir = mkdtempSync(join(tmpdir(), "haben-gliedern-"));
  try {
    writeFileSync(join(dir, "beleg.pdf"), pdf);
    return execFileSync("pdftotext", [join(dir, "beleg.pdf"), "-"], { encoding: "utf8" }).replace(/[\s  ]+/g, " ");
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Überschrift, Zwischensumme und ausgeblendeter Preis je Position (#2084): auf allen Wegen gespeichert, nur auf dem Blatt
// wirksam; Summen und E-Rechnung bleiben, wie sie ohne die Angaben wären
describe.skipIf(!testDatabaseUrl)("Positionen gliedern (Postgres, #2084)", () => {
  let invoices: typeof import("./index.ts");
  let quotes: typeof import("./quotes.ts");
  let recurring: typeof import("./recurring.ts");
  let orderDocuments: typeof import("./order-documents.ts");
  let contacts: typeof import("../stammdaten/contacts.ts");
  let sql: postgres.Sql;
  let contactId: string;
  const actor = "test-user";

  beforeAll(async () => {
    sql = await setupTestDb();
    invoices = await import("./index.ts");
    quotes = await import("./quotes.ts");
    recurring = await import("./recurring.ts");
    orderDocuments = await import("./order-documents.ts");
    contacts = await import("../stammdaten/contacts.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate recurring_invoices, quote_lines, quotes, quote_number_counters, journal_lines, journal_entries,
      invoice_lines, invoices, invoice_number_counters, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, ust_id, bundesland, iban, bic, bank, payment_term_days)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'DE123456789', 'BY',
              'DE89370400440532013000', 'COBADEFFXXX', 'Commerzbank', 14)`;
    const contact = await contacts.createContact(actor, {
      kundennummer: "10001",
      name: "Beispiel GmbH",
      strasse: "Hafenstraße 5",
      plz: "20457",
      ort: "Hamburg",
      land: "DE",
      email: "kunde@example.com",
      ustId: "",
      iban: "",
      leitwegId: "",
      defaultFormat: null,
    });
    contactId = contact.id;
  });

  // Ein Paket aus drei Positionen ohne Preis mit Zwischensumme, dazu eine Zusatzleistung mit Preis
  const konzept = {
    description: "Konzept",
    quantity: 1000,
    unit: "Psch." as const,
    unitPrice: 80_000,
    taxRate: 1900 as const,
    heading: "Paket Website",
    hidePrice: true,
  };
  const gestaltung = { description: "Gestaltung", quantity: 1000, unit: "Psch." as const, unitPrice: 120_000, taxRate: 1900 as const, hidePrice: true };
  const umsetzung = {
    description: "Umsetzung",
    quantity: 1000,
    unit: "Psch." as const,
    unitPrice: 100_000,
    taxRate: 1900 as const,
    hidePrice: true,
    subtotalAfter: true,
  };
  const schulung = { description: "Schulung", quantity: 5000, unit: "Std." as const, unitPrice: 9_000, taxRate: 1900 as const, heading: "Zusätzlich" };
  const paket = [konzept, gestaltung, umsetzung, schulung];
  const gespeichert = [
    { heading: "Paket Website", subtotal_after: false, hide_price: true },
    { heading: "", subtotal_after: false, hide_price: true },
    { heading: "", subtotal_after: true, hide_price: true },
    { heading: "Zusätzlich", subtotal_after: false, hide_price: false },
  ];
  const gliederung = async (table: "invoice_lines" | "quote_lines", column: "invoice_id" | "quote_id", id: string) =>
    (await sql`select heading, subtotal_after, hide_price from ${sql(table)} where ${sql(column)} = ${id} order by position`).map((r) => ({ ...r }));
  const entwurf = (lines: object[]) =>
    invoices.createDraft(actor, {
      contactId,
      issueDate: "2026-11-02",
      serviceFrom: null,
      serviceTo: null,
      paymentTermDays: 14,
      format: "zugferd",
      note: "",
      lines: lines as never,
    });
  /** Teile, die das Blatt zeigen muss, und der ausgeblendete Einzelpreis, den es nicht zeigen darf */
  const blattStimmt = (pdf: Uint8Array | null | undefined) => {
    expect(pdf).toBeTruthy();
    const text = pdfText(pdf!);
    if (text === null) return;
    expect(text).toContain("Paket Website");
    expect(text).toContain("Zusätzlich");
    expect(text).toContain("Zwischensumme 3.000,00 €");
    expect(text).not.toContain("1.200,00 €");
    expect(text).toContain("450,00 €");
  };

  it("die festgeschriebene Rechnung zeigt die Gliederung im PDF, das XML nennt alle Preise; Storno und Kopie behalten sie", async () => {
    const rechnung = await invoices.finalizeInvoice(actor, (await entwurf(paket)).id, kleinunternehmerStand);
    expect(await gliederung("invoice_lines", "invoice_id", rechnung.id)).toEqual(gespeichert);
    blattStimmt(rechnung.pdf);
    // E-Rechnung wie ohne Gliederung: jede Position mit Preis (BT-146) und Betrag (BT-131)
    expect(rechnung.xml).toContain("<ram:ChargeAmount>1200.00</ram:ChargeAmount>");
    expect(rechnung.xml).toContain("<ram:LineTotalAmount>1200.00</ram:LineTotalAmount>");
    expect(rechnung.xml).not.toContain("Paket Website");
    const ohne = await invoices.finalizeInvoice(
      actor,
      (await entwurf(paket.map(({ heading: _h, hidePrice: _p, subtotalAfter: _s, ...rest }) => rest))).id,
      kleinunternehmerStand,
    );
    // Dieselbe Rechnung ohne Gliederung, bis auf ihre Nummer
    expect(rechnung.xml!.replaceAll(rechnung.number!, "NR")).toBe(ohne.xml!.replaceAll(ohne.number!, "NR"));

    // Der Lieferschein zeigt die Überschriften, aber keine Zwischensumme: Er hat keine Preise
    const lieferschein = pdfText((await orderDocuments.deliveryNotePdf("rechnung", rechnung.id)).pdf);
    if (lieferschein !== null) {
      expect(lieferschein).toContain("Paket Website");
      expect(lieferschein).toContain("Zusätzlich");
      expect(lieferschein).not.toContain("Zwischensumme");
    }

    const storno = await invoices.cancelInvoice(actor, rechnung.id, "2026-11-03");
    expect(await gliederung("invoice_lines", "invoice_id", storno.id)).toEqual(gespeichert);
    const kopie = await invoices.copyInvoice(actor, rechnung.id, "2026-12-01");
    expect(await gliederung("invoice_lines", "invoice_id", kopie.id)).toEqual(gespeichert);
  }, 60_000);

  it("Angebot: PDF mit Gliederung; Kopie und Rechnung aus dem Angebot behalten sie", async () => {
    const angebotsEntwurf = await quotes.createQuoteDraft(actor, {
      contactId,
      issueDate: "2026-11-02",
      validUntil: "2026-11-30",
      serviceFrom: null,
      serviceTo: null,
      intro: "",
      note: "",
      lines: paket as never,
    });
    const angebot = await quotes.finalizeQuote(actor, angebotsEntwurf.id);
    expect(await gliederung("quote_lines", "quote_id", angebot.id)).toEqual(gespeichert);
    blattStimmt((await quotes.loadQuotePdf(angebot.id))?.pdf);

    const kopie = await quotes.copyQuote(actor, angebot.id, "2026-12-01");
    expect(await gliederung("quote_lines", "quote_id", kopie.id)).toEqual(gespeichert);
    await quotes.setQuoteDecision(actor, angebot.id, "angenommen");
    const ausAngebot = await quotes.quoteToInvoice(actor, angebot.id, "2026-12-01");
    expect(await gliederung("invoice_lines", "invoice_id", ausAngebot.id)).toEqual(gespeichert);
  }, 60_000);

  it("die wiederkehrende Rechnung gibt die Gliederung an jede Rechnung weiter", async () => {
    await recurring.createRecurring(actor, {
      name: "Paket Beispiel GmbH",
      active: true,
      contactId,
      format: "zugferd",
      paymentTermDays: 14,
      note: "",
      taxTreatment: "regulaer",
      exemptionReason: "",
      lines: paket,
      recurrence: "P1Y" as const,
      nextDate: "2026-11-02",
      endDate: null,
      servicePeriod: "laufend",
      mode: "entwurf",
    });
    expect((await recurring.runDueRecurring("2026-11-02", kleinunternehmerStand)).created).toBe(1);
    const [erzeugt] = await sql`select id from invoices`;
    expect(await gliederung("invoice_lines", "invoice_id", erzeugt!.id)).toEqual(gespeichert);
  }, 60_000);
});
