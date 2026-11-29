import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../test-db.ts";
import { actor, erlaubt, firma, korrektur, pruefeInvarianten, rechnung, umgebung, umsatz } from "../auswertungen/test-korrektur-ausbuchung.ts";

/*
 * Rechnungskorrektur nach Ausbuchung (#2121) auf der Zeitachse: Der Deckel gilt an jedem Tag ab dem Datum der Korrektur,
 * an dem sich Korrekturen oder Ausbuchungen ändern, je mit dem Stand bis zu diesem Tag. Jeder Fall prüft die Grenze auf
 * den Cent (erlaubt und 1 Cent mehr abgewiesen) und danach Journal und Voranmeldung.
 */
describe.skipIf(!testDatabaseUrl)("Rechnungskorrektur nach Ausbuchung: Stichtage (Postgres)", () => {
  const u = umgebung();

  /** 100,00 € zu 19 % (119,00 €); Forderungsausfall über `betrag` am `am`, auf Wunsch aufgehoben am `auf` */
  async function ausgebucht(betrag: number, am: string, auf?: string) {
    const r = await rechnung(u, [{ netto: 10_000, satz: 1900 }]);
    await u.bank.writeOff(actor, { kind: "forderungsausfall", invoiceId: r.id, date: am, amount: betrag });
    if (auf) {
      const [w] = await u.sql`select id from write_offs where invoice_id = ${r.id} and reverses_id is null order by created_at desc limit 1`;
      await u.bank.reverseWriteOff(actor, (w as { id: string }).id, auf);
    }
    return r;
  }

  it.each([
    ["SKR03", "soll"],
    ["SKR04", "ist"],
  ] as const)(
    "%s/%s: Korrektur vor einer später aufgehobenen Ausbuchung zählt am Tag der Ausbuchung",
    async (kontenrahmen, versteuerung) => {
      await firma(u, { kontenrahmen, versteuerung });
      // 59,50 € vom 05.10. bis 05.11. ausgebucht; eine Korrektur vom 01.10. gilt auch am 05.10.: höchstens 59,50 € bleiben
      const r = await ausgebucht(5_950, "2026-10-05", "2026-11-05");
      expect(await erlaubt(u, r.id, 1900, 5_001, { datum: "2026-10-01" })).toBe(false);
      expect(await erlaubt(u, r.id, 1900, 5_000, { datum: "2026-10-01" })).toBe(true);
      await korrektur(u, r.id, [{ netto: -5_000, satz: 1900 }], { datum: "2026-10-01" });
      await pruefeInvarianten(u, r.id);
    },
    60_000,
  );

  it("Korrektur nach der Aufhebung datiert: der volle Betrag ist wieder frei, 1 Cent davor nicht", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll" });
    const r = await ausgebucht(11_900, "2026-10-05", "2026-11-05");
    await u.bank.allocate(actor, { kind: "invoice", transactionId: await umsatz(u, 11_900, "2026-11-05"), invoiceId: r.id, amount: 11_900 });
    expect(await erlaubt(u, r.id, 1900, 1, { datum: "2026-11-04" })).toBe(false);
    expect(await erlaubt(u, r.id, 1900, 10_000, { datum: "2026-11-05" })).toBe(true);
    await korrektur(u, r.id, [{ netto: -10_000, satz: 1900 }], { datum: "2026-11-05" });
    await pruefeInvarianten(u, r.id);
  }, 60_000);

  it("ohne Aufhebung gilt dieselbe Grenze vor, am und nach dem Tag der Ausbuchung", async () => {
    await firma(u, { kontenrahmen: "SKR04", versteuerung: "soll" });
    const r = await ausgebucht(5_950, "2026-10-10");
    for (const datum of ["2026-10-09", "2026-10-10", "2026-10-11"]) {
      expect(await erlaubt(u, r.id, 1900, 5_000, { datum })).toBe(true);
      expect(await erlaubt(u, r.id, 1900, 5_001, { datum })).toBe(false);
    }
  }, 60_000);

  it("mehrere Korrekturen mit verschiedenen Daten um eine aufgehobene und eine neue Ausbuchung", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll", rechtsform: "gmbh" });
    // 01.10. −10,00 €; 59,50 € ausgebucht vom 05.10. bis 25.10.; 30.10. −20,00 €; 03.11. neuer Ausfall über 11,90 €
    const r = await ausgebucht(5_950, "2026-10-05", "2026-10-25");
    await korrektur(u, r.id, [{ netto: -1_000, satz: 1900 }], { datum: "2026-10-01" });
    await korrektur(u, r.id, [{ netto: -2_000, satz: 1900 }], { datum: "2026-10-30" });
    await u.bank.writeOff(actor, { kind: "forderungsausfall", invoiceId: r.id, date: "2026-11-03", amount: 1_190 });
    // Vom 15.10.: dort 90,00 € netto gegen 59,50 € Ausbuchung, also höchstens −40,00 € (heute erlaubte −60,00 €)
    expect(await erlaubt(u, r.id, 1900, 4_000, { datum: "2026-10-15" })).toBe(true);
    expect(await erlaubt(u, r.id, 1900, 4_001, { datum: "2026-10-15" })).toBe(false);
    // Vom 26.10., nach der Aufhebung: bindet der Ausfall vom 03.11. mit 10,00 € netto gegen 70,00 €
    expect(await erlaubt(u, r.id, 1900, 6_000, { datum: "2026-10-26" })).toBe(true);
    expect(await erlaubt(u, r.id, 1900, 6_001, { datum: "2026-10-26" })).toBe(false);
    await korrektur(u, r.id, [{ netto: -4_000, satz: 1900 }], { datum: "2026-10-20" });
    // Eine weitere vom 05.10. ließe am 20.10. weniger als 59,50 € stehen, schon 1 Cent ist zu viel
    expect(await erlaubt(u, r.id, 1900, 1, { datum: "2026-10-05" })).toBe(false);
    // Vom 26.10.: heute 30,00 € netto gegen 11,90 € Ausfall, also höchstens −20,00 €
    expect(await erlaubt(u, r.id, 1900, 2_001, { datum: "2026-10-26" })).toBe(false);
    await korrektur(u, r.id, [{ netto: -2_000, satz: 1900 }], { datum: "2026-10-26" });
    await pruefeInvarianten(u, r.id);
  }, 120_000);

  it("Skonto über den Bankabgleich, später mit der Zuordnung aufgehoben: zählt bis zur Aufhebung", async () => {
    await firma(u, { kontenrahmen: "SKR04", versteuerung: "ist" });
    const r = await rechnung(u, [{ netto: 10_000, satz: 1900 }]);
    await u.bank.allocateWithRest(actor, {
      transactionId: await umsatz(u, 11_543, "2026-10-08"),
      target: { kind: "invoice", invoiceId: r.id },
      rest: "skonto",
    });
    const [w] = await u.sql<{ date: string }[]>`select date::text from write_offs where invoice_id = ${r.id}`;
    const [a] = await u.sql<{ id: string }[]>`select id from allocations where invoice_id = ${r.id}`;
    await u.bank.reverseAllocation(actor, a!.id, "2026-11-02");
    // 3,57 € Skonto vom Tag der Zahlung bis 02.11.; vorher datiert lässt die Korrektur 3,57 € brutto stehen
    expect(w!.date).toBe("2026-10-08");
    expect(await erlaubt(u, r.id, 1900, 9_700, { datum: "2026-10-20" })).toBe(true);
    expect(await erlaubt(u, r.id, 1900, 9_701, { datum: "2026-10-20" })).toBe(false);
    expect(await erlaubt(u, r.id, 1900, 9_999, { datum: "2026-11-02" })).toBe(true);
  }, 60_000);

  it("gleichzeitig festgeschrieben: zwei Korrekturen, die nur einzeln unter dem Deckel bleiben, gehen nicht beide durch", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll" });
    // 59,50 € ausgebucht; je −30,00 € lässt 83,30 € stehen, beide zusammen 47,60 €
    const r = await ausgebucht(5_950, "2026-10-05");
    const entwuerfe = await Promise.all(
      [0, 1].map(() => u.invoices.createDraft(actor, { ...entwurf(r.contactId!), lines: [zeile(-3_000)] }, { kind: "korrektur", correctsId: r.id })),
    );
    const { kleinunternehmerStand } = await import("../auswertungen/test-umsatz-stand.ts");
    const ergebnisse = await Promise.allSettled(entwuerfe.map((e) => u.invoices.finalizeInvoice(actor, e.id, kleinunternehmerStand)));
    expect(ergebnisse.map((e) => e.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((ergebnisse.find((e) => e.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/ausgebucht/);
    await pruefeInvarianten(u, r.id);
  }, 60_000);

  it("Meldung bei inzwischen aufgehobener Ausbuchung: nennt den Tag und rät nicht zur Aufhebung", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll" });
    // 119,00 € vom 05.10. bis 05.11. ausgebucht; heute ist nichts mehr ausgebucht, die Korrektur vom 20.10. trifft es trotzdem
    const r = await ausgebucht(11_900, "2026-10-05", "2026-11-05");
    const k = await u.invoices.createDraft(actor, { ...entwurf(r.contactId!), lines: [zeile(-5_000)] }, { kind: "korrektur", correctsId: r.id });
    const [meldung] = await u.invoices.finalizeIssues(k.id);
    expect(meldung).toMatch(/^Am 20\.10\.2026 waren 119,00\u00a0€ als Skonto oder Forderungsausfall ausgebucht/);
    expect(meldung).toMatch(/Datiere die Korrektur sonst auf den Tag der Aufhebung oder später/);
    expect(meldung).not.toMatch(/Hebe sonst zuerst die Ausbuchung auf/);
  }, 60_000);

  it("Meldung, wenn nur der Tag einer früheren Korrektur scheitert und nichts aufgehoben ist: rät, später zu datieren", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll" });
    // 100,00 € zu 19 % und 100,00 € zu 7 %, die Hälfte ausgebucht (je Satz 50,00 € netto). Am 25.10. ein falscher Satz
    // berichtigt: −20,00 € zu 19 %, +10,00 € zu 7 %. Eine Korrektur vom 20.10. über −55,00 € zu 7 % hält heute (55,00 €
    // stehen), am 20.10. stünden nur 45,00 € netto. Die Ausbuchung gilt weiter; aufzuheben ist nichts.
    const r = await rechnung(u, [
      { netto: 10_000, satz: 1900 },
      { netto: 10_000, satz: 700 },
    ]);
    await u.bank.writeOff(actor, { kind: "forderungsausfall", invoiceId: r.id, date: "2026-10-05", amount: 11_300 });
    await korrektur(
      u,
      r.id,
      [
        { netto: -2_000, satz: 1900 },
        { netto: 1_000, satz: 700 },
      ],
      { datum: "2026-10-25" },
    );
    const k = await u.invoices.createDraft(
      actor,
      { ...entwurf(r.contactId!), lines: [{ ...zeile(-5_500), taxRate: 700 as const }] },
      { kind: "korrektur", correctsId: r.id },
    );
    const [meldung] = await u.invoices.finalizeIssues(k.id);
    expect(meldung).toMatch(/^Am 20\.10\.2026 waren 113,00 € als Skonto oder Forderungsausfall ausgebucht/);
    expect(meldung).toMatch(/Datiere die Korrektur sonst später$/);
    expect(meldung).not.toMatch(/Aufhebung|Hebe sonst/);
    // Am Tag der Berichtigung datiert geht sie
    expect(await erlaubt(u, r.id, 700, 5_500, { datum: "2026-10-25" })).toBe(true);
  }, 60_000);

  it("REST-API: eine Korrektur lässt sich dort nicht festschreiben, auch nicht unter dem Deckel", async () => {
    await firma(u, { kontenrahmen: "SKR03", versteuerung: "soll" });
    const r = await ausgebucht(5_950, "2026-10-05");
    const k = await u.invoices.createDraft(actor, { ...entwurf(r.contactId!), lines: [zeile(-10_000)] }, { kind: "korrektur", correctsId: r.id });
    const { kleinunternehmerStand } = await import("../auswertungen/test-umsatz-stand.ts");
    const result = await u.invoices.finalizeExternalDraft(actor, k.id, { source: "ebay", senden: false, umsatzStand: kleinunternehmerStand });
    expect(result).toMatchObject({ ok: false, code: "unprocessable" });
    const [row] = await u.sql`select status from invoices where id = ${k.id}`;
    expect(row).toMatchObject({ status: "draft" });
  }, 60_000);

  const entwurf = (contactId: string) => ({
    contactId,
    issueDate: "2026-10-20",
    serviceFrom: null,
    serviceTo: null,
    paymentTermDays: 14,
    format: "zugferd" as const,
    note: "",
  });
  const zeile = (netto: number) => ({ description: "Beratung", quantity: 1000, unit: "Psch." as const, unitPrice: netto, taxRate: 1900 as const });
});
