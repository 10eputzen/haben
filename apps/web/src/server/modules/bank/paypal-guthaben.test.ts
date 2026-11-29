import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * PayPal-Aktivitätenexport mit der Spalte „Auswirkung auf Guthaben“ (#2025): Vormerkungen (Memo) und Einbehaltungen
 * kommen nicht ins Konto, die ausstehende Bankgutschrift zu einer Lastschrift schon. Das Konto des Dienstleisters
 * ändert sich damit um dieselbe Summe wie die Spalte „Guthaben“ des Exports; die Lastschrift auf der Bank findet die
 * Bankgutschrift als Geldtransit. Ein erneuter Import, auch eines späteren Exports, legt nichts doppelt an.
 * Fälle aus dem Issue, Namen und Codes erfunden.
 */

const KOPF = `"Datum","Uhrzeit","Zeitzone","Name","Typ","Status","Währung","Brutto","Gebühr","Netto","Transaktionscode","Zugehöriger Transaktionscode","Guthaben","Auswirkung auf Guthaben"`;

/** Februar: Zahlung per Lastschrift, Guthaben 0,00 → 0,00 */
const LASTSCHRIFT = [
  KOPF,
  `"12.02.2026","09:14:02","MEZ","Beispiel Versand GmbH","Allgemeine Autorisierung","Ausstehend","EUR","-6,99","0,00","-6,99","1AA00000AA0000001","","0,00","Memo"`,
  `"12.02.2026","09:14:02","MEZ","Beispiel Versand GmbH","PayPal Express-Zahlung","Abgeschlossen","EUR","-6,99","0,00","-6,99","2BB00000BB0000002","1AA00000AA0000001","-6,99","Soll"`,
  `"12.02.2026","09:14:02","MEZ","","Bankgutschrift auf PayPal-Konto","Ausstehend","EUR","6,99","0,00","6,99","3CC00000CC0000003","2BB00000BB0000002","0,00","Haben"`,
  `"12.02.2026","09:14:03","MEZ","Beispiel Versand GmbH","Allgemeine Autorisierung","Abgeschlossen","EUR","-6,99","0,00","-6,99","1AA00000AA0000001","","0,00","Memo"`,
].join("\n");

/** Juli: Zahlung aus dem Guthaben, Guthaben 116,00 → 110,81 */
const AUS_GUTHABEN = [
  KOPF,
  `"15.07.2026","10:41:18","MESZ","Beispiel Versand GmbH","Allgemeine Autorisierung","Ausstehend","EUR","-5,19","0,00","-5,19","8HH00000HH0000008","","116,00","Memo"`,
  `"15.07.2026","10:41:18","MESZ","","Einbehaltung für offene Autorisierung","Ausstehend","EUR","-5,19","0,00","-5,19","9JJ00000JJ0000009","8HH00000HH0000008","110,81","Soll"`,
  `"15.07.2026","10:41:21","MESZ","Beispiel Versand GmbH","PayPal Express-Zahlung","Abgeschlossen","EUR","-5,19","0,00","-5,19","0KK00000KK0000010","8HH00000HH0000008","105,62","Soll"`,
  `"15.07.2026","10:41:21","MESZ","","Rückbuchung allgemeiner Einbehaltung","Abgeschlossen","EUR","5,19","0,00","5,19","1LL00000LL0000011","9JJ00000JJ0000009","110,81","Haben"`,
  `"15.07.2026","10:41:21","MESZ","Beispiel Versand GmbH","Allgemeine Autorisierung","Abgeschlossen","EUR","-5,19","0,00","-5,19","8HH00000HH0000008","","110,81","Memo"`,
].join("\n");

const datei = (text: string, filename = "paypal.csv") => ({ bytes: new TextEncoder().encode(text), filename });

const dkb = (date: string, amount: string) => {
  const head = `"Girokonto";"DE12120300001234567890"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
  const row = [
    date,
    date,
    "Gebucht",
    "Nordlicht",
    "PayPal Europe S.a.r.l. et Cie S.C.A",
    "PP.1234.PP Beispiel Versand GmbH",
    "Ausgang",
    "LU89751000135104200E",
    amount,
    "LU96ZZZ0000000000000000058",
    "ABCD1234",
    "",
  ];
  return datei(`﻿${head}${row.map((c) => `"${c}"`).join(";")}\n`, "dkb.csv");
};

describe.skipIf(!testDatabaseUrl)("PayPal-Export: nur was das Guthaben ändert (Postgres, #2025)", () => {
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

  async function firma(kontenrahmen: "SKR03" | "SKR04", versteuerung: "ist" | "soll") {
    await leeren(sql)`truncate allocations, bank_transactions, bank_imports, bank_accounts, journal_lines, journal_entries, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, kontenrahmen, versteuerung)
      values (1, 'Nordlicht Software', 'Hafenallee 3', '28217', 'Bremen', 'rechnung@example.com', '60/145/12345', 'HB', ${kontenrahmen}, ${versteuerung})`;
    return bank.createProviderAccount(actor, { name: "PayPal", provider: "paypal" });
  }

  const saldo = async (accountId: string) => (await bank.listAccounts()).find((a) => a.id === accountId)?.providerBalance;

  it.each([
    ["SKR03", "ist", { "1200": -699, "1360": 0, "1361": 699 }],
    ["SKR04", "soll", { "1800": -699, "1460": 0, "1461": 699 }],
  ] as const)(
    "%s, %s: Lastschrift, Summe wie die Spalte „Guthaben“, Geldtransit zur Bankgutschrift, erneuter Import ohne Dubletten",
    async (kr, versteuerung, konten) => {
      const paypal = await firma(kr, versteuerung);
      const ersterImport = await bank.importStatement(actor, datei(LASTSCHRIFT), paypal.id);
      expect(ersterImport).toMatchObject({ added: 2 });
      // Guthaben im Export: 0,00 vor der ersten und nach der letzten Zeile
      expect(await saldo(paypal.id)).toBe(0);

      // Derselbe Export noch einmal und ein späterer, in dem PayPal die Gutschrift abgeschlossen nennt: nichts kommt doppelt
      expect(await bank.importStatement(actor, datei(LASTSCHRIFT, "nochmal.csv"), paypal.id)).toMatchObject({ added: 0 });
      const spaeter = LASTSCHRIFT.replace(`"Bankgutschrift auf PayPal-Konto","Ausstehend"`, `"Bankgutschrift auf PayPal-Konto","Abgeschlossen"`);
      expect(await bank.importStatement(actor, datei(spaeter, "spaeter.csv"), paypal.id)).toMatchObject({ added: 0 });
      expect(await sql`select count(*)::int as n from bank_transactions where bank_account_id = ${paypal.id}`).toEqual([{ n: 2 }]);

      const { accountId: giroId } = await bank.importStatement(actor, dkb("14.02.26", "-6,99"), null);
      const [lastschrift] = await sql<{ id: string }[]>`select id from bank_transactions where bank_account_id = ${giroId}`;
      const [gutschrift] = await sql<{ id: string }[]>`select id from bank_transactions where bank_account_id = ${paypal.id} and amount = 699`;
      expect((await bank.transactionDetail(lastschrift!.id))?.direct).toMatchObject({ kind: "geldtransit", counterpart: { id: gutschrift!.id } });
      await bank.allocateTransfer(actor, { transactionId: lastschrift!.id, counterpartId: gutschrift!.id });

      const rows = await sql<
        { account: string; saldo: number }[]
      >`select account, sum(debit - credit)::int as saldo from journal_lines group by account order by 1`;
      expect(Object.fromEntries(rows.map((r) => [r.account, r.saldo]))).toEqual(konten);
      // Offen bleibt im PayPal-Konto nur die Zahlung an den Händler
      expect((await bank.listTransactions(paypal.id, "offen", "")).map((t) => t.amount)).toEqual([-699]);
    },
    30_000,
  );

  it("Zahlung aus dem Guthaben: nur die Zahlung, Summe wie die Spalte „Guthaben“ (116,00 → 110,81), erneuter Import ohne Dubletten", async () => {
    const paypal = await firma("SKR03", "ist");
    expect(await bank.importStatement(actor, datei(AUS_GUTHABEN), paypal.id)).toMatchObject({ added: 1 });
    expect(await saldo(paypal.id)).toBe(110_81 - 116_00);
    expect(await bank.importStatement(actor, datei(AUS_GUTHABEN, "nochmal.csv"), paypal.id)).toMatchObject({ added: 0 });
    expect(await saldo(paypal.id)).toBe(-5_19);
  }, 30_000);
});
