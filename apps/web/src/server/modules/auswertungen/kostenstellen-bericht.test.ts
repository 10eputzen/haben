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

  async function buchen(datum: string, text: string, zeilen: readonly { konto: string; saldo: number; kost?: string; kost2?: string }[]) {
    return sql.begin(async (tx) => {
      const [e] = await tx<{ id: string }[]>`insert into journal_entries (date, description, source_type, source_id, kontenrahmen)
        values (${datum}, ${text}, 'manuell', gen_random_uuid(), 'SKR03') returning id`;
      for (const z of zeilen) {
        await tx`insert into journal_lines (entry_id, account, debit, credit, kost1, kost2) values
          (${e!.id}, ${z.konto}, ${Math.max(z.saldo, 0)}, ${Math.max(-z.saldo, 0)}, ${z.kost ?? null}, ${z.kost2 ?? null})`;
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

  it("wertet Erlöse und Aufwand getrennt in beiden Dimensionen aus", async () => {
    await sql`insert into cost_centers (dimension, code, name, created_by, archived_at) values
      ('kost1', 'A', 'Fahrzeug A', 'test', null), ('kost2', 'A', 'Projekt A', 'test', '2026-07-01'), ('kost2', 'C', 'Projekt C', 'test', null)
      on conflict (dimension, code) do nothing`;
    const erloes = await buchen("2026-06-02", "Leistung", [
      { konto: "8400", saldo: -20_000, kost: "A", kost2: "A" },
      { konto: "1776", saldo: -3_800, kost2: "A" },
      { konto: "1400", saldo: 23_800, kost2: "A" },
    ]);
    await buchen("2026-06-03", "Skonto", [
      { konto: "8730", saldo: 2_000, kost2: "A" },
      { konto: "1400", saldo: -2_000 },
    ]);
    await buchen("2026-06-04", "Ausfall", [
      { konto: "2400", saldo: 1_000, kost2: "A" },
      { konto: "1400", saldo: -1_000 },
    ]);
    await buchen("2026-06-05", "KOST1 ohne KOST2", [
      { konto: "8400", saldo: -5_000, kost: "A" },
      { konto: "1200", saldo: 5_000 },
    ]);
    await buchen("2026-07-01", "Gegenbuchung", [
      { konto: "8400", saldo: 20_000, kost: "A", kost2: "A" },
      { konto: "1400", saldo: -20_000 },
    ]);

    const juni = { von: "2026-06-01", bis: "2026-06-30", seite: 1, kostenstelle: "A" };
    const kost2 = await bericht({ ...juni, dimension: "kost2" });
    expect(kost2.gruppen).toEqual([
      { code: null, name: "Ohne Kostenstelle", betrag: 0, erloese: 5_000 },
      { code: "A", name: "Projekt A", betrag: 1_000, erloese: 18_000 },
      { code: "C", name: "Projekt C", betrag: 0, erloese: 0 },
    ]);
    expect(kost2.buchungen).toMatchObject([
      { konto: "2400", art: "aufwand", betrag: 1_000 },
      { konto: "8730", art: "erloes", betrag: -2_000 },
      { konto: "8400", art: "erloes", betrag: 20_000, buchungId: erloes },
    ]);
    const kost1 = await bericht(juni);
    expect(kost1.gruppen.find((g) => g.code === "A")).toMatchObject({ name: "Fahrzeug A", betrag: 0, erloese: 25_000 });
    const juli = await bericht({ ...juni, von: "2026-07-01", bis: "2026-07-31", dimension: "kost2" });
    expect(juli.gruppen.find((g) => g.code === "A")?.erloese).toBe(-20_000);
    expect(juli.buchungen).toMatchObject([{ text: "Gegenbuchung", betrag: -20_000 }]);
    const beideMonate = await bericht({ ...juni, bis: "2026-07-31", dimension: "kost2" });
    expect(beideMonate.buchungen.filter((b) => b.konto === "8400").map((b) => b.text)).toEqual(["Gegenbuchung", "Leistung"]);
  });
});
