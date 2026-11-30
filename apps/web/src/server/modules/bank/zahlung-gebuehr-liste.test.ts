import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

describe.skipIf(!testDatabaseUrl)("Zähler „Offen“ bei Zahlung und Gebühr eines Zahlungsdienstleisters (Postgres)", () => {
  let bank: typeof import("./index.ts");
  let sql: postgres.Sql;
  const actor = "test-user";

  beforeAll(async () => {
    sql = await setupTestDb();
    bank = await import("./index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate write_offs, allocations, bank_transactions, bank_imports, bank_accounts, journal_lines, journal_entries, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, telefon, steuernummer, ust_id, bundesland, iban, versteuerung, kontenrahmen)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '+49 941 1', '198/113/10010',
              'DE123456789', 'BY', 'DE89370400440532013000', 'ist', 'SKR03')`;
  });

  /** `anzahl` Umsätze ohne Referenz neben der Auszahlung, wie viele Umsätze eines Monats */
  const masse = (betrag: number, anzahl: number, kennung = "masse") =>
    sql`insert into bank_transactions (bank_account_id, import_id, booking_date, amount, counterparty_name, purpose, dedup_hash)
      select bank_account_id, import_id, booking_date, 100, 'Masse', 'Verkauf', ${kennung} || '-' || g
      from bank_transactions, generate_series(1, ${anzahl}::int) g where amount = ${betrag}`;
  const sortierung = { feld: "datum", richtung: "ab" } as const;

  it("zählt Zahlung und Gebühr einer Bewegung einmal, wie die Liste sie in einer Zeile zeigt", async () => {
    const stripe = await bank.createProviderAccount(actor, { name: "Stripe", provider: "stripe" });
    const csv = [
      "balance_transaction_id,created_utc,available_on_utc,currency,gross,fee,net,reporting_category,description",
      "txn_1,2026-10-01 10:00:00,2026-10-08 00:00:00,eur,59.50,1.50,58.00,charge,Rechnung",
      "txn_2,2026-10-02 10:00:00,2026-10-09 00:00:00,eur,10.00,0.50,9.50,charge,Spende",
      "txn_3,2026-10-08 06:00:00,2026-10-08 00:00:00,eur,-67.50,0.00,-67.50,payout,STRIPE PAYOUT",
    ].join("\n");
    await bank.importStatement(actor, { bytes: new TextEncoder().encode(csv), filename: "stripe.csv" }, stripe.id);
    const zaehler = async () => (await bank.listAccounts()).find((a) => a.id === stripe.id)?.openCount;

    // Fünf Umsätze, drei Zeilen: zwei Zahlungen mit ihrer Gebühr und die Auszahlung
    expect(await zaehler()).toBe(3);
    // Der Zähler der Filterleiste zählt alle Zeilen der Liste ebenso
    expect((await bank.listAccounts()).find((a) => a.id === stripe.id)).toMatchObject({ transactionCount: 3, hasTransactions: true });
  }, 30_000);

  it("zählt die Treffer jenseits der Grenze der Liste nur, wenn die Liste voll ist, und nicht beim Filter „Vorschlag“", async () => {
    const stripe = await bank.createProviderAccount(actor, { name: "Stripe", provider: "stripe" });
    const csv = [
      "balance_transaction_id,created_utc,available_on_utc,currency,gross,fee,net,reporting_category,description",
      "txn_1,2026-10-01 10:00:00,2026-10-08 00:00:00,eur,59.50,1.50,58.00,charge,Rechnung",
      "txn_3,2026-10-08 06:00:00,2026-10-08 00:00:00,eur,-58.00,0.00,-58.00,payout,STRIPE PAYOUT",
    ].join("\n");
    await bank.importStatement(actor, { bytes: new TextEncoder().encode(csv), filename: "stripe.csv" }, stripe.id);
    const voll = bank.UMSATZ_LISTENLIMIT;

    expect(await bank.listenGrenze([stripe.id], "alle", "", 3)).toBeNull();
    // Erst mit mehr Treffern als die Liste fasst: 504 Umsätze, Zahlung und Gebühr zählen wie die geladenen je für sich
    await masse(-5800, 501);
    expect(await bank.listenGrenze([stripe.id], "alle", "", voll)).toEqual({ treffer: 504 });
    expect(await bank.listenGrenze([stripe.id], "offen", "Masse", voll)).toEqual({ treffer: 501 });
    expect(await bank.listenGrenze([stripe.id], "zugeordnet", "", voll)).toBeNull();
    expect(await bank.listenGrenze([stripe.id], "vorschlag", "", voll)).toEqual({ treffer: null });
  }, 30_000);

  it("zählt an der Grenze Umsätze, nicht Zeilen: Zahlung und Gebühr einer Bewegung zählen zweimal, wie die geladenen (#1974)", async () => {
    const stripe = await bank.createProviderAccount(actor, { name: "Stripe", provider: "stripe" });
    const csv = [
      "balance_transaction_id,created_utc,available_on_utc,currency,gross,fee,net,reporting_category,description",
      "txn_1,2026-10-01 10:00:00,2026-10-08 00:00:00,eur,59.50,1.50,58.00,charge,Rechnung",
      "txn_2,2026-10-02 10:00:00,2026-10-09 00:00:00,eur,10.00,0.50,9.50,charge,Spende",
      "txn_3,2026-10-08 06:00:00,2026-10-08 00:00:00,eur,-67.50,0.00,-67.50,payout,STRIPE PAYOUT",
    ].join("\n");
    await bank.importStatement(actor, { bytes: new TextEncoder().encode(csv), filename: "stripe.csv" }, stripe.id);
    // 503 Umsätze in 501 Zeilen: zwei Zahlungen mit ihrer Gebühr, die Auszahlung und 498 weitere
    await masse(-6750, 498);
    const liste = await bank.umsatzauswahl([{ id: stripe.id, purpose: "zahlungsdienstleister" }], "alle", "", sortierung);
    expect(liste).toHaveLength(bank.UMSATZ_LISTENLIMIT);
    // Unter der Grenze zählt die Filterleiste Zeilen, an der Grenze Umsätze wie der Satz unter der Liste
    expect((await bank.listAccounts()).find((a) => a.id === stripe.id)).toMatchObject({ transactionCount: 501, transactionTotal: 503 });
    expect(await bank.listenGrenze([stripe.id], "alle", "", liste.length)).toEqual({ treffer: 503 });
  }, 30_000);

  it("nennt bei genau 500 Treffern keine Grenze, ab 501 alle Treffer (#1974)", async () => {
    const stripe = await bank.createProviderAccount(actor, { name: "Stripe", provider: "stripe" });
    const csv = [
      "balance_transaction_id,created_utc,available_on_utc,currency,gross,fee,net,reporting_category,description",
      "txn_3,2026-10-08 06:00:00,2026-10-08 00:00:00,eur,-67.50,0.00,-67.50,payout,STRIPE PAYOUT",
    ].join("\n");
    await bank.importStatement(actor, { bytes: new TextEncoder().encode(csv), filename: "stripe.csv" }, stripe.id);
    const konto = [{ id: stripe.id, purpose: "zahlungsdienstleister" as const }];
    await masse(-6750, 499);
    const genau = await bank.umsatzauswahl(konto, "offen", "", sortierung);
    expect(genau).toHaveLength(500);
    expect(await bank.listenGrenze([stripe.id], "offen", "", genau.length)).toBeNull();

    await masse(-6750, 1, "noch-einer");
    const mehr = await bank.umsatzauswahl(konto, "offen", "", sortierung);
    expect(mehr).toHaveLength(500);
    expect(await bank.listenGrenze([stripe.id], "offen", "", mehr.length)).toEqual({ treffer: 501 });
  }, 30_000);

  it("fasst an der Grenze auf einem Bankkonto nichts zusammen, auch wenn eine Referenz wie die einer Gebühr endet (#1974)", async () => {
    const konto = await bank.createAccount(actor, { name: "Geschäftskonto", iban: "DE02120300000000202051" });
    const [einfuhr] = await sql<{ id: string }[]>`insert into bank_imports (bank_account_id, filename, sha256, format, added, skipped)
      values (${konto.id}, 'konto.csv', 'konto', 'csv', 502, 0) returning id`;
    await sql`insert into bank_transactions (bank_account_id, import_id, booking_date, amount, counterparty_name, purpose, bank_reference, dedup_hash)
      values (${konto.id}, ${einfuhr!.id}, '2026-10-01', 5950, 'Kunde', 'Rechnung', 'r-1', 'r-1'),
             (${konto.id}, ${einfuhr!.id}, '2026-10-01', -150, 'Bank', 'Entgelt', 'r-1-gebuehr', 'r-1-gebuehr')`;
    await masse(5950, 500);

    // Wie die Liste (gruppiereGebuehren nur für Zahlungsdienstleister) bleiben beide eigene Zeilen
    expect(await bank.listenGrenze([konto.id], "alle", "", bank.UMSATZ_LISTENLIMIT)).toEqual({ treffer: 502 });
    // Der Zähler an der Grenze zählt alle Umsätze des Kontos
    expect((await bank.listAccounts()).find((a) => a.id === konto.id)).toMatchObject({ transactionCount: 502, transactionTotal: 502 });
  }, 30_000);

  it("zeigt bei 510 Zahlungen mit Gebühr nach Betrag und Gegenpartei die ersten 500 Umsätze, nie eine leere Liste (#1974, Runde 4)", async () => {
    const stripe = await bank.createProviderAccount(actor, { name: "Stripe", provider: "stripe" });
    const tag = (i: number) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    const zahlungen = Array.from(
      { length: 510 },
      (_, i) => `txn_${i},${tag(i)} 10:00:00,${tag(i)} 12:00:00,eur,${100 + i}.00,1.50,${98 + i}.50,charge,Kunde ${i}`,
    );
    const csv = [
      "balance_transaction_id,created_utc,available_on_utc,currency,gross,fee,net,reporting_category,description",
      ...zahlungen,
      "payout_1,2027-12-30 06:00:00,2027-12-30 08:00:00,eur,-9999.00,0.00,-9999.00,payout,STRIPE PAYOUT",
    ].join("\n");
    await bank.importStatement(actor, { bytes: new TextEncoder().encode(csv), filename: "stripe.csv" }, stripe.id);
    const konto = [{ id: stripe.id, purpose: "zahlungsdienstleister" as const }];
    // 1.021 Umsätze: Der Satz sagt „die ersten 500 von 1.021 Umsätzen“, der Zähler an der Grenze ebenso Umsätze
    for (const feld of ["betrag", "gegenpartei", "datum"] as const)
      for (const richtung of ["auf", "ab"] as const) {
        const liste = await bank.umsatzauswahl(konto, "alle", "", { feld, richtung });
        expect(liste, `${feld} ${richtung}`).toHaveLength(bank.UMSATZ_LISTENLIMIT);
        expect(await bank.listenGrenze([stripe.id], "alle", "", liste.length)).toEqual({ treffer: 1021 });
      }
    const offen = await bank.umsatzauswahl(konto, "offen", "", { feld: "betrag", richtung: "ab" });
    expect(offen).toHaveLength(bank.UMSATZ_LISTENLIMIT);
    expect((await bank.listAccounts()).find((a) => a.id === stripe.id)).toMatchObject({ transactionCount: 511, transactionTotal: 1021 });
  }, 120_000);
});
