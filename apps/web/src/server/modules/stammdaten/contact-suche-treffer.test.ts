import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * #1051: contactSearchFilter sucht die Ansprechpartner jetzt als eigene Abfrage von Ids (`inEinerVon`). Treffer
 * wie vorher: über Name und E-Mail einer Person, in der Kontaktliste auch über Telefon und PLZ, archivierte und die
 * falsche Rolle bleiben draußen. Alle Daten sind erfunden.
 */

describe.skipIf(!testDatabaseUrl)("Treffer der Kontaktsuche (#1051, Postgres)", () => {
  let sql: postgres.Sql;
  let persons: typeof import("./contact-persons.ts");
  let contacts: typeof import("./contacts.ts");
  let suche: typeof import("./contact-search.ts");
  const actor = "test-user";

  beforeAll(async () => {
    sql = await setupTestDb();
    persons = await import("./contact-persons.ts");
    contacts = await import("./contacts.ts");
    suche = await import("./contact-search.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate invoices, quotes, contact_persons, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name) values (1, 'Testfirma')`;
    const rows = (await sql`insert into contacts (name, telefon, plz, is_customer, is_supplier, archived_at) values
        ('Nordwerk Software GmbH', '+49 40 777888', '20095', true, false, null),
        ('Rheinpixel GmbH', '', '50667', false, true, null),
        ('Altbestand KG', '', '10115', true, false, now())
      returning id, name`) as unknown as { id: string; name: string }[];
    const id = (name: string) => rows.find((r) => r.name === name)!.id;
    await persons.createContactPerson(actor, id("Nordwerk Software GmbH"), {
      name: "Mara Quellmann",
      email: "mara@nordwerk.example",
      telefon: "",
      funktion: "",
    });
    await persons.createContactPerson(actor, id("Rheinpixel GmbH"), {
      name: "Jonas Quellmann",
      email: "einkauf@rheinpixel.example",
      telefon: "",
      funktion: "",
    });
    await persons.createContactPerson(actor, id("Altbestand KG"), { name: "Erna Quellmann", email: "", telefon: "", funktion: "" });
  });

  const namen = (liste: { name: string }[]) => liste.map((k) => k.name).sort();

  it("findet in der Schnellsuche Kontakte über Name und E-Mail eines Ansprechpartners, ohne archivierte", async () => {
    expect(namen((await suche.searchContacts("Quellmann")).hits)).toEqual(["Nordwerk Software GmbH", "Rheinpixel GmbH"]);
    expect(namen((await suche.searchContacts("einkauf@rheinpixel")).hits)).toEqual(["Rheinpixel GmbH"]);
    expect(namen((await suche.searchContacts("Nordwerk")).hits)).toEqual(["Nordwerk Software GmbH"]);
  });

  it("filtert die Kontaktliste über Ansprechpartner, Telefon und PLZ, mit Rolle und auf Wunsch mit archivierten", async () => {
    expect(namen(await contacts.listContacts(false, undefined, "Quellmann"))).toEqual(["Nordwerk Software GmbH", "Rheinpixel GmbH"]);
    expect(namen(await contacts.listContacts(true, undefined, "Quellmann"))).toEqual(["Altbestand KG", "Nordwerk Software GmbH", "Rheinpixel GmbH"]);
    expect(namen(await contacts.listContacts(true, "kunde", "Quellmann"))).toEqual(["Altbestand KG", "Nordwerk Software GmbH"]);
    expect(namen(await contacts.listContacts(false, "lieferant", "Quellmann"))).toEqual(["Rheinpixel GmbH"]);
    expect(namen(await contacts.listContacts(false, undefined, "777888"))).toEqual(["Nordwerk Software GmbH"]);
    expect(namen(await contacts.listContacts(false, undefined, "50667"))).toEqual(["Rheinpixel GmbH"]);
    // Telefon und PLZ nur in der Liste, nicht in der Schnellsuche
    expect((await suche.searchContacts("777888")).hits).toEqual([]);
  });
});
