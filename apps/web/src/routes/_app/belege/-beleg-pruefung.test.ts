import { describe, expect, it } from "vitest";
import type { DocumentFields } from "./-beleg-felder.ts";
import { type DocumentFigures, documentFieldErrors, documentInput } from "./-beleg-pruefung.ts";

// Ein gesetztes, dann ausgeblendetes Häkchen „Teilleistungen je Monat“ schickt das Formular als „nein“ (sonst lehnt das
// Schema des Servers das Speichern ab)
describe("documentInput: Teilleistungen je Monat (#2182)", () => {
  const felder = (reverseCharge: string | null, serviceFrom: string, serviceTo: string) =>
    ({
      ...{ supplierName: "Beispiel Cloud Ltd.", supplierUstId: "", supplierContactId: null, invoiceNumber: "A-1", note: "" },
      ...{ documentDate: "2026-04-05", dueDate: "", serviceFrom, serviceTo, category: "software" },
      ...{ ownAccountId: "", payment: "bank", vorsteuerAnteil: "", erstattetBezahltes: false, reverseCharge, teilleistungen13b: true },
      ...{ exchangeRate: "", exchangeRateGeladen: null, exchangeRateDate: "", assetMethod: "linear" },
    }) as unknown as DocumentFields;
  const zahlen = { parsed: [], foreign: false, gross: 30_000, currencyCode: "EUR", privateShareValue: 0, parsedSplits: [] } as unknown as DocumentFigures;

  it("gilt nur, wo das Häkchen zu sehen ist", () => {
    expect(documentInput(felder("eu", "2026-01-01", "2026-03-31"), zahlen, false, []).teilleistungen13b).toBe(true);
    expect(documentInput(felder("drittland", "2026-01-01", "2026-03-31"), zahlen, false, []).teilleistungen13b).toBe(false);
    expect(documentInput(felder("eu", "2026-01-15", "2026-02-10"), zahlen, false, []).teilleistungen13b).toBe(false);
  });

  it("gilt nicht in Fremdwährung und nicht an einer Gutschrift", () => {
    const usd = { ...zahlen, foreign: true, currencyCode: "USD" } as DocumentFigures;
    const gutschrift = { ...zahlen, gross: -30_000 } as DocumentFigures;
    expect(documentInput(felder("eu", "2026-01-01", "2026-03-31"), usd, false, []).teilleistungen13b).toBe(false);
    expect(documentInput(felder("eu", "2026-01-01", "2026-03-31"), gutschrift, false, []).teilleistungen13b).toBe(false);
  });

  it("zeigt am Häkchen, wenn der Zeitraum nicht aus ganzen Monaten besteht", () => {
    expect(documentFieldErrors(felder("eu", "2026-01-15", "2026-04-14"), [], [], zahlen).teilleistungen13b).toBeNull();
    expect(documentFieldErrors(felder("eu", "2026-01-15", "2026-03-31"), [], [], zahlen).teilleistungen13b).toMatch(/am 14\.03\.2026 oder am 14\.04\.2026/);
  });
});
