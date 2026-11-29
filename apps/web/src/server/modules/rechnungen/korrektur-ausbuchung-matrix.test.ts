import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../test-db.ts";
import {
  actor,
  firma,
  gebuchteAnteile,
  grenzeUndInvarianten,
  kleinsterRest,
  korrektur,
  pruefeInvarianten,
  rechnung,
  stand,
  umgebung,
  umsatz,
} from "../auswertungen/test-korrektur-ausbuchung.ts";

/*
 * Rechnungskorrektur nach Skonto oder Forderungsausfall (#2121) als Matrix über Kontenrahmen, Versteuerung und
 * Rechtsform, mit 19 % und 7 % auf einer Rechnung. Grenze auf den Cent und Invarianten: test-korrektur-ausbuchung.ts.
 */
describe.skipIf(!testDatabaseUrl)("Rechnungskorrektur nach Ausbuchung: Matrix (Postgres)", () => {
  const u = umgebung();

  const firmen = [
    { kontenrahmen: "SKR03", versteuerung: "soll", rechtsform: "einzelunternehmen" },
    { kontenrahmen: "SKR04", versteuerung: "ist", rechtsform: "einzelunternehmen" },
    { kontenrahmen: "SKR03", versteuerung: "ist", rechtsform: "einzelunternehmen" },
    { kontenrahmen: "SKR04", versteuerung: "soll", rechtsform: "gmbh" },
    { kontenrahmen: "SKR03", versteuerung: "soll", rechtsform: "gmbh" },
  ] as const;

  it.each(firmen)(
    "%o: Teilzahlung, Rest als Forderungsausfall, 19 % und 7 %: Grenze je Satz auf den Cent",
    async (f) => {
      await firma(u, f);
      const r = await rechnung(u, [
        { netto: 33_333, satz: 1900 },
        { netto: 12_345, satz: 700 },
      ]);
      await u.bank.allocate(actor, { kind: "invoice", transactionId: await umsatz(u, 20_000), invoiceId: r.id, amount: 20_000 });
      await u.bank.writeOff(actor, { kind: "forderungsausfall", invoiceId: r.id, date: "2026-11-10" });
      const { amount, shares } = await gebuchteAnteile(u, r.id);
      expect(amount).toBe(r.gross - 20_000);

      // Zuerst 7 %: der Rest zu 19 % zählt fürs Brutto mit
      const rest7 = kleinsterRest(shares.get(700)!, 700, amount, 33_333 + Math.round(33_333 * 0.19));
      expect(await grenzeUndInvarianten(u, r.id, 700, 12_345)).toBe(12_345 - rest7);
      // Dann 19 %: der 7-%-Satz steht jetzt auf rest7
      const rest19 = kleinsterRest(shares.get(1900)!, 1900, amount, rest7 + Math.round(rest7 * 0.07));
      expect(await grenzeUndInvarianten(u, r.id, 1900, 33_333)).toBe(33_333 - rest19);
    },
    180_000,
  );

  it.each(firmen)(
    "%o: Skonto aus dem Bankabgleich auf 19 % und 7 %, dann zwei Korrekturen nacheinander",
    async (f) => {
      await firma(u, f);
      const r = await rechnung(u, [
        { netto: 10_000, satz: 1900 },
        { netto: 10_000, satz: 700 },
      ]);
      // 226,00 € brutto, 219,22 € gezahlt (3 % Skonto = 6,78 €)
      await u.bank.allocateWithRest(actor, { transactionId: await umsatz(u, 21_922), target: { kind: "invoice", invoiceId: r.id }, rest: "skonto" });
      expect((await gebuchteAnteile(u, r.id)).amount).toBe(678);
      // Erst eine Teilkorrektur zu 19 %, dann die größte weitere
      await korrektur(u, r.id, [{ netto: -5_000, satz: 1900 }]);
      await pruefeInvarianten(u, r.id);
      await grenzeUndInvarianten(u, r.id, 1900, 5_000);
      await grenzeUndInvarianten(u, r.id, 700, 10_000);
      // Der Kunde bekommt höchstens zurück, was er gezahlt hat
      const brutto = [...(await stand(u, r.id)).values()].reduce((sum, x) => sum + x.base + x.tax, 0);
      expect(r.gross - brutto).toBeLessThanOrEqual(21_922);
    },
    240_000,
  );
});
