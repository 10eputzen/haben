import { expect, it } from "vitest";
import { setupTestDb, testDatabaseUrl } from "../../test-db.ts";

it.skipIf(!testDatabaseUrl)(
  "eine konkurrierende Adressänderung überträgt keine Gebietsbestätigung auf die alte Anschrift",
  async () => {
    const sql = await setupTestDb();
    const { updateContact } = await import("./contacts.ts");
    let parallel: ReturnType<typeof updateContact> | undefined;
    try {
      const alt = {
        kundennummer: "",
        name: "Profil",
        adresszusatz: "",
        strasse: "Beispielstraße 1",
        plz: "10115",
        ort: "Berlin",
        land: "DE",
        email: "",
        ustId: "",
        iban: "",
        leitwegId: "",
        defaultFormat: null,
      };
      const [row] = await sql`insert into contacts (name, strasse, plz, ort, land)
      values (${alt.name}, ${alt.strasse}, ${alt.plz}, ${alt.ort}, ${alt.land}) returning id`;
      await sql.begin(async (tx) => {
        await tx`update contacts set plz='27499', ort='Helgoland', vat_territory='helgoland' where id=${row!.id}`;
        parallel = updateContact("test", row!.id, { ...alt, name: "Profil umbenannt" });
        await expect
          .poll(
            async () => {
              await tx`select pg_stat_clear_snapshot()`;
              const [waiting] = await tx`select exists(select 1 from pg_stat_activity where datname = current_database()
          and wait_event_type = 'Lock' and query ilike '%contacts%') as reached`;
              return waiting!.reached;
            },
            { timeout: 2_000 },
          )
          .toBe(true);
      });
      expect(await parallel).toMatchObject({ ort: "Berlin", plz: "10115", vatTerritory: null });
    } finally {
      await parallel?.catch(() => undefined);
      await sql.end();
    }
  },
  15_000,
);
