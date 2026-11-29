import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

// Eine gleichzeitig gebuchte Eröffnung sieht post() erst unter der Sperre der Hash-Kette (0065), also nach dem Einfügen
// (gefunden im TDD-Review von #2145, als die Prüfung nur noch davor lief)
describe.skipIf(!testDatabaseUrl)("post(): gleichzeitige Eröffnung (Postgres)", () => {
  let sql: postgres.Sql;
  let manual: typeof import("./manual.ts");
  let ledger: typeof import("./ledger.ts");
  let actorMod: typeof import("../../db/actor.ts");
  let buchhaltung: typeof import("./index.ts");
  const actor = "test-user";

  beforeAll(async () => {
    sql = await setupTestDb();
    manual = await import("./manual.ts");
    ledger = await import("./ledger.ts");
    actorMod = await import("../../db/actor.ts");
    buchhaltung = await import("./index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  it("eine Buchung, die auf die Sperre einer gerade gebuchten Eröffnung wartet, landet nicht vor ihr", async () => {
    await leeren(sql)`truncate journal_lines, journal_entries, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, kontenrahmen, versteuerung, rechtsform)
      values (1, 'Testfirma GmbH', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'BY',
              'SKR04', 'soll', 'gmbh')`;
    let freigeben!: () => void;
    const warten = new Promise<void>((resolve) => (freigeben = resolve));
    let gebucht!: () => void;
    const eroeffnungSteht = new Promise<void>((resolve) => (gebucht = resolve));
    // Eröffnung zum 1.1.2026, Transaktion bleibt offen und hält die Sperre der Hash-Kette
    const eroeffnung = actorMod.withActor(actor, async (tx) => {
      const books = await buchhaltung.openBooks(tx);
      await ledger.post(tx, books, {
        date: "2026-01-01",
        description: "Eröffnung",
        sourceType: "eroeffnung",
        sourceId: crypto.randomUUID(),
        lines: [
          { account: "1800", debit: 100_000, credit: 0, taxCode: null },
          { account: "9000", debit: 0, credit: 100_000, taxCode: null },
        ],
      });
      gebucht();
      await warten;
    });
    await eroeffnungSteht;
    // Gleichzeitig eine Umbuchung vor der Eröffnung
    const davor = manual.createManualEntry(
      actor,
      {
        date: "2025-12-15",
        description: "Darlehen des Gesellschafters umgebucht",
        lines: [
          { account: "3510", debit: 50_000, credit: 0 },
          { account: "3514", debit: 0, credit: 50_000 },
        ],
      },
      "2026-10-04",
    );
    const ergebnis = davor.then(
      () => "gebucht",
      (error: Error) => error.message,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
    freigeben();
    await eroeffnung;
    expect(await ergebnis).toContain("Die Bücher beginnen am 01.01.2026");
    expect(await sql`select 1 from journal_entries where date < '2026-01-01'`).toHaveLength(0);
  }, 30_000);
});
