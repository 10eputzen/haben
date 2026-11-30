import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../test-db.ts";

/*
 * #1051: Die Buchungssuche holt je Teil der `union` nur die neuesten `limit + 1` Buchungen. Die äußere Abfrage muss
 * trotzdem die neuesten `limit` aller Teile liefern, bei gleichem Datum nach `created_at`, und „Weitere“ richtig setzen.
 */

describe.skipIf(!testDatabaseUrl)("Grenze je Teil der Buchungssuche (#1051, Postgres)", () => {
  let sql: postgres.Sql;
  let suche: typeof import("../modules/buchhaltung/search.ts");

  beforeAll(async () => {
    sql = await setupTestDb();
    suche = await import("../modules/buchhaltung/search.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate journal_lines, journal_entries, company cascade`;
    await sql`insert into company (id, name) values (1, 'Testfirma')`;
  });

  /** Eine ausgeglichene Buchung; `konto` im Soll, 1200 im Haben, Betrag ohne Bezug zur Eingabe */
  async function buchen(datum: string, text: string, konto: string, erstellt: string) {
    await sql.begin(async (tx) => {
      const [je] = await tx`insert into journal_entries (date, description, source_type, source_id, kontenrahmen, created_at)
        values (${datum}, ${text}, 'manuell', gen_random_uuid(), 'SKR03', ${erstellt}::timestamptz) returning id`;
      await tx`insert into journal_lines (entry_id, account, debit, credit) values (${je!.id}, ${konto}, 1234, 0), (${je!.id}, '1200', 0, 1234)`;
      await tx`update journal_entries set locked_at = now() where id = ${je!.id}`;
    });
  }

  const treffer = async (eingabe: string, limit = 5) => (await suche.searchBuchhaltung(eingabe, ["bookings"], limit)).bookings!;

  it("liefert die neuesten Treffer über Konto und Buchungstext gemischt, nicht die ältesten eines Teils", async () => {
    // Teil Konto: 4930 an ungeraden Tagen; Teil Text: „Wartung 4930“ an geraden Tagen auf einem anderen Konto
    for (let tag = 1; tag <= 24; tag++) {
      const datum = `2026-01-${String(tag).padStart(2, "0")}`;
      if (tag % 2 === 1) await buchen(datum, `Konto ${tag}`, "4930", "2026-02-01T10:00:00Z");
      else await buchen(datum, `Wartung 4930 ${tag}`, "4400", "2026-02-01T10:00:00Z");
    }
    const { hits, more } = await treffer("4930");
    expect(hits.map((h) => h.date)).toEqual(["2026-01-24", "2026-01-23", "2026-01-22", "2026-01-21", "2026-01-20"]);
    expect(more).toBe(true);
  });

  it("sortiert bei gleichem Datum nach dem Zeitpunkt der Erfassung, auch wenn ein Teil mehr Treffer hat als die Grenze", async () => {
    for (let i = 1; i <= 9; i++) await buchen("2026-03-10", `Konto gleich ${i}`, "4930", `2026-03-10T10:0${i}:00Z`);
    const { hits, more } = await treffer("4930");
    expect(hits.map((h) => h.description)).toEqual(["Konto gleich 9", "Konto gleich 8", "Konto gleich 7", "Konto gleich 6", "Konto gleich 5"]);
    expect(more).toBe(true);
  });

  it("setzt „Weitere“ erst ab einem Treffer über der Grenze", async () => {
    for (let tag = 1; tag <= 5; tag++) await buchen(`2026-04-0${tag}`, `Konto ${tag}`, "4930", "2026-04-10T10:00:00Z");
    expect((await treffer("4930")).more).toBe(false);
    expect((await treffer("4930")).hits).toHaveLength(5);
    await buchen("2026-04-06", "Wartung 4930", "4400", "2026-04-10T10:00:00Z");
    const { hits, more } = await treffer("4930");
    expect(more).toBe(true);
    expect(hits[0]!.description).toBe("Wartung 4930");
  });

  it("findet über den Bruttobetrag die neuesten, wenn ein Betrag in mehr Buchungen steht als die Grenze", async () => {
    for (let tag = 1; tag <= 12; tag++) await buchen(`2026-05-${String(tag).padStart(2, "0")}`, `Betrag ${tag}`, "4930", "2026-05-20T10:00:00Z");
    const { hits, more } = await treffer("12,34");
    expect(hits.map((h) => h.description)).toEqual(["Betrag 12", "Betrag 11", "Betrag 10", "Betrag 9", "Betrag 8"]);
    expect(more).toBe(true);
  });
});
