import { ACCOUNTS } from "@haben/core";
import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../test-db.ts";
import { kleinunternehmerStand } from "../auswertungen/test-umsatz-stand.ts";
import { actor, firma, groessteMinderung, korrektur, ohneAbweichung, saldo, umgebung, umsatz } from "../auswertungen/test-korrektur-ausbuchung.ts";

/*
 * Rechnungskorrektur nach Skonto (#2121) bei einer neuen Bilanz-Anzahlungskette der GmbH: Das Skonto steht auf der
 * Anforderung, korrigiert wird die Schlussrechnung, die sie ersetzt. Die größte erlaubte Korrektur lässt Umsatzsteuer
 * und Erlös nicht unter 0 und das Journal passt zur Voranmeldung.
 */
describe.skipIf(!testDatabaseUrl)("Rechnungskorrektur nach Ausbuchung: Bilanz-Anzahlungskette (Postgres)", () => {
  const u = umgebung();

  it.each(["SKR03", "SKR04"] as const)(
    "%s: Skonto auf die Anforderung, größte Korrektur der Schlussrechnung",
    async (kontenrahmen) => {
      await firma(u, { kontenrahmen, versteuerung: "soll", rechtsform: "gmbh" });
      const { createCostCenter } = await import("../kostenstellen/index.ts");
      const kost1Id = await createCostCenter(actor, { dimension: "kost1", code: "PROJEKT", name: "Projekt" });
      const basis = {
        contactId: u.contactId,
        issueDate: "2026-09-01",
        serviceFrom: null,
        serviceTo: null,
        paymentTermDays: 14,
        format: "zugferd" as const,
        note: "",
      };
      const anforderung = await u.invoices.finalizeInvoice(
        actor,
        (
          await u.invoices.createDraft(actor, {
            ...basis,
            variant: "abschlag",
            advanceType: "anzahlung",
            lines: [{ description: "Anzahlung vor Leistung", quantity: 1000, unit: "Psch.", unitPrice: 30_000, taxRate: 1900, kost1Id }],
          })
        ).id,
        kleinunternehmerStand,
      );
      expect(anforderung.advanceAccounting).toBe("deferred");
      await u.bank.allocateWithRest(actor, { transactionId: await umsatz(u, 34_986), target: { kind: "invoice", invoiceId: anforderung.id }, rest: "skonto" });
      const [skonto] = await u.bank.listWriteOffs({ invoiceId: anforderung.id });
      expect(skonto?.taxShares).toMatchObject([{ rate: 1900, base: 600, tax: 114, kostenstellen: [{ kost1: "PROJEKT", betrag: 600 }] }]);
      const schluss = await u.invoices.finalizeInvoice(
        actor,
        (
          await u.invoices.createDraft(actor, {
            ...basis,
            issueDate: "2026-10-20",
            serviceFrom: "2026-10-10",
            serviceTo: "2026-10-20",
            variant: "schluss",
            deducts: [anforderung.id],
            lines: [{ description: "Gesamtleistung", quantity: 1000, unit: "Psch.", unitPrice: 100_000, taxRate: 1900, kost1Id }],
          })
        ).id,
        kleinunternehmerStand,
      );
      const c = await groessteMinderung(u, schluss.id, 1900, 100_000);
      await korrektur(u, schluss.id, [{ netto: -c, satz: 1900, kost1Id }]);
      const a = ACCOUNTS[u.kr];
      expect(await saldo(u, [a.ust[1900], a.ustNichtFaellig[1900]])).toBeGreaterThanOrEqual(0);
      expect(await saldo(u, [a.erloese[1900], a.skontiGewaehrt, a.forderungsverluste])).toBeGreaterThanOrEqual(0);
      await ohneAbweichung(u);
      expect(c).toBeLessThanOrEqual(70_000);
    },
    180_000,
  );
});
