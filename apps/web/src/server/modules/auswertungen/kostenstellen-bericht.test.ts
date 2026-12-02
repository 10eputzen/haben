import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

describe.skipIf(!testDatabaseUrl)("Gebuchte Kosten je Kostenstelle (Postgres)", () => {
  let sql: postgres.Sql;
  let bericht: typeof import("./kostenstellen-bericht.ts").kostenstellenBericht;

  beforeAll(async () => {
    sql = await setupTestDb();
    bericht = (await import("./kostenstellen-bericht.ts")).kostenstellenBericht;
    await leeren(sql)`truncate journal_lines, journal_entries, cost_centers, company cascade`;
    await sql`insert into company (id, name, kontenrahmen) values (1, 'Musterwerkstatt', 'SKR03')`;
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  async function buchen(datum: string, text: string, zeilen: readonly { konto: string; saldo: number; kost?: string }[]) {
    return sql.begin(async (tx) => {
      const [e] = await tx<{ id: string }[]>`insert into journal_entries (date, description, source_type, source_id, kontenrahmen)
        values (${datum}, ${text}, 'manuell', gen_random_uuid(), 'SKR03') returning id`;
      for (const z of zeilen) {
        await tx`insert into journal_lines (entry_id, account, debit, credit, kost1) values
          (${e!.id}, ${z.konto}, ${Math.max(z.saldo, 0)}, ${Math.max(-z.saldo, 0)}, ${z.kost ?? null})`;
      }
      await tx`update journal_entries set locked_at = now() where id = ${e!.id}`;
      return e!.id;
    });
  }

  it("trennt Fahrzeugkosten und unzugeordnete Kosten; Teilzahlung zählt nicht doppelt", async () => {
    await sql`insert into cost_centers (dimension, code, name, created_by) values
      ('kost1', 'A', 'Fahrzeug A', 'test'), ('kost1', 'B', 'Fahrzeug B', 'test')`;
    const beleg = await buchen("2026-03-02", "Tankrechnung", [
      { konto: "4530", saldo: 6_000, kost: "A" },
      { konto: "4530", saldo: 4_000, kost: "B" },
      { konto: "1576", saldo: 1_900 },
      { konto: "1600", saldo: -11_900 },
    ]);
    await buchen("2026-03-05", "Teilzahlung", [
      { konto: "1600", saldo: 5_950 },
      { konto: "1200", saldo: -5_950 },
    ]);
    await buchen("2026-03-15", "Nicht zugeordnet", [
      { konto: "4530", saldo: 2_500 },
      { konto: "1200", saldo: -2_500 },
    ]);
    await buchen("2026-03-21", "Anschaffung", [
      { konto: "0320", saldo: 20_000, kost: "A" },
      { konto: "1200", saldo: -20_000 },
    ]);
    await buchen("2026-03-22", "Kfz-Steuer", [
      { konto: "4510", saldo: 12_000, kost: "B" },
      { konto: "1200", saldo: -12_000 },
    ]);
    await (await import("../eigene-konten/index.ts")).createOwnAccount("test", { account: "4581", name: "Kosten Fahrzeug B", parentCategory: "kfzBetrieb" });
    await buchen("2026-03-23", "Kfz-Kosten eigenes Konto", [
      { konto: "4581", saldo: 4_000, kost: "B" },
      { konto: "1200", saldo: -4_000 },
    ]);
    await buchen("2026-04-04", "Korrektur", [
      { konto: "4530", saldo: -6_000, kost: "A" },
      { konto: "1200", saldo: 6_000 },
    ]);

    const maerz = { von: "2026-03-01", bis: "2026-03-31", seite: 1 };
    const { gruppen, buchungen } = await bericht({ ...maerz, kostenstelle: "A" });
    expect(gruppen.map(({ code, betrag }) => [code, betrag])).toEqual([
      [null, 2_500],
      ["A", 6_000],
      ["B", 20_000],
    ]);
    expect(buchungen).toMatchObject([{ buchungId: beleg, text: "Tankrechnung", konto: "4530", soll: 6_000, haben: 0 }]);
    expect((await bericht({ ...maerz, kostenstelle: "" })).buchungen).toMatchObject([{ text: "Nicht zugeordnet" }]);
    expect((await bericht({ ...maerz, kostenstelle: "B" })).buchungen.map((b) => b.konto)).toEqual(["4581", "4510", "4530"]);
    expect((await bericht({ ...maerz, bis: "2026-04-30" })).gruppen.find((g) => g.code === "A")?.betrag).toBe(0);
  });
});
