import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

describe.skipIf(!testDatabaseUrl)("Jahresabschluss mit Lohn und Eröffnung (Postgres)", () => {
  let sql: postgres.Sql;
  let abschluss: typeof import("./abschluss.ts");
  let lohn: typeof import("../lohn/index.ts");
  let manual: typeof import("./manual.ts");
  let employeeId: string;
  const actor = "abschluss-test";
  beforeAll(async () => {
    sql = await setupTestDb();
    abschluss = await import("./abschluss.ts");
    lohn = await import("../lohn/index.ts");
    manual = await import("./manual.ts");
  }, 30000);
  afterAll(async () => {
    await sql?.end();
  });
  beforeEach(async () => {
    await leeren(sql)`truncate employees, payslips, journal_entries, year_closings, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, steuernummer, bundesland, rechtsform, kontenrahmen)
      values (1, 'Nordlicht Software GmbH', 'Musterstraße 1', '93047', 'Regensburg', '198/113/10134', 'BY', 'gmbh', 'SKR04')`;
    const [e] = await sql`insert into employees (personalnummer, vorname, nachname, geburtsdatum, steuer_id, steuerklasse, art, monatsgehalt,
      krankenversicherung, statusfeststellung, eintritt, austritt)
      values (1, 'Max', 'Beispiel', '1985-03-27', '86095742719', 1, 'ggf', 10000, 'privat', 'versicherungsfrei', '2026-12-01', '2026-12-31') returning id`;
    employeeId = e!.id;
    await sql`update employees set strasse = 'Lindenweg 1', plz = '93047', ort = 'Regensburg' where id = ${employeeId}`;
  });

  it("sperrt fehlenden Lohn und Entwürfe, lässt den vollständigen Beschäftigungszeitraum zu", async () => {
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/Lohn 2026.*12/);
    await lohn.abrechnen(actor, { year: 2026, month: 12, zahltag: "2026-12-31" });
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/Lohn 2026.*12/);
    const [p] = await sql`select id from payslips where employee_id = ${employeeId}`;
    await lohn.festschreiben(actor, { id: p!.id, gegengeprueft: true }, "2026-12-31");
    expect(await abschluss.closeYear(actor, 2026, "2027-01-10")).toMatchObject({ intact: true });
  });

  it("lässt ein Storno ohne festgeschriebene Ersatzabrechnung nicht durch", async () => {
    await lohn.abrechnen(actor, { year: 2026, month: 12, zahltag: "2026-12-31" });
    const [p] = await sql`select id from payslips where employee_id = ${employeeId}`;
    await lohn.festschreiben(actor, { id: p!.id, gegengeprueft: true }, "2026-12-31");
    const { entwurf } = await lohn.stornieren(actor, { id: p!.id, grund: "Gegenprobe" }, "2027-01-05");
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/Lohn 2026.*12/);
    await lohn.festschreiben(actor, { id: entwurf!, gegengeprueft: true }, "2027-01-05");
    expect(await abschluss.closeYear(actor, 2026, "2027-01-10")).toMatchObject({ intact: true });
  });

  it("prüft Teilmonate, aber keine Beschäftigung vollständig vor oder nach dem Jahr", async () => {
    await sql`update employees set eintritt = '2026-12-16', austritt = '2026-12-18'`;
    await sql`insert into employees (personalnummer, vorname, nachname, geburtsdatum, steuerklasse, art, monatsgehalt, eintritt, austritt)
      values (2, 'Erika', 'Vorjahr', '1980-04-12', 1, 'ggf', 10000, '2025-01-01', '2025-12-31'),
             (3, 'Max', 'Folgejahr', '1980-04-12', 1, 'ggf', 10000, '2027-01-01', null)`;
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/Lohn 2026.*12/);
    const stand = await abschluss.jahresabschluss(2026, "2027-01-10");
    expect(stand.issues).toEqual([{ tone: "fehler", text: expect.stringMatching(/Max Beispiel: Lohn 2026.*12/) }]);
  });

  it("prüft eine gleichzeitig geänderte Beschäftigungszeit erst nach deren Commit", async () => {
    await sql`update employees set eintritt = '2027-01-01', austritt = null`;
    const [database] = await sql<{ name: string }[]>`select current_database() as name`;
    const observer = postgres(testDatabaseUrl!, { max: 1, onnotice: () => {} });
    let release!: () => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const changing = sql.begin(async (tx) => {
      await tx`select set_config('haben.actor', ${actor}, true)`;
      await tx`update employees set eintritt = '2026-12-01' where id = ${employeeId}`;
      started();
      await gate;
    });
    await Promise.race([ready, changing]);
    const closing = abschluss.closeYear(actor, 2026, "2027-01-10").catch((error: unknown) => error);
    try {
      // Wartet auf die tatsächliche Datenbanksperre; keine zeitgesteuerte Annahme über die Reihenfolge.
      await vi.waitFor(async () => {
        const [r] = await observer`select count(*)::int as n from pg_stat_activity
          where datname = ${database!.name} and wait_event = 'advisory'`;
        expect(r!.n).toBeGreaterThan(0);
      });
    } finally {
      release();
      await changing;
      await observer.end();
    }
    expect(await closing).toBeInstanceOf(abschluss.AbschlussError);
    expect(String(await closing)).toMatch(/Lohn 2026.*12/);
  });

  it.each(["SKR03", "SKR04"] as const)("%s: sperrt unvollständige Eröffnungsbestände auch am Server", async (kontenrahmen) => {
    await leeren(sql)`truncate employees cascade`;
    await sql`update company set kontenrahmen = ${kontenrahmen}`;
    await manual.createManualEntry(
      actor,
      {
        kind: "eroeffnung",
        date: "2026-01-01",
        description: "Unvollständiger Vortrag",
        lines: [
          { account: kontenrahmen === "SKR04" ? "1800" : "1200", debit: 2500000, credit: 0 },
          { account: "9000", debit: 0, credit: 2500000 },
        ],
      },
      "2027-01-10",
    );
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/9000.*nicht ausgeglichen/);
    expect((await abschluss.jahresabschluss(2026, "2027-01-10")).issues).toContainEqual(
      expect.objectContaining({ tone: "fehler", text: expect.stringContaining("9000") }),
    );
    expect(await sql`select * from year_closings`).toEqual([]);
  });

  it("sperrt alle Beschäftigungsmonate eines Jahres ohne Abrechnung", async () => {
    await sql`update employees set eintritt = '2027-01-01', austritt = null`;
    await expect(abschluss.closeYear(actor, 2027, "2028-01-15")).rejects.toThrow(/Lohn 2027.*01, 02.*12/);
    expect(await sql`select * from year_closings`).toEqual([]);
  });

  it("sperrt auch ein Konto ohne Bilanz- oder GuV-Posten", async () => {
    await leeren(sql)`truncate employees cascade`;
    await manual.createManualEntry(
      actor,
      {
        kind: "umbuchung",
        date: "2026-12-31",
        description: "Ergebnisverwendung ohne Abschlussposten",
        lines: [
          { account: "7700", debit: 10000, credit: 0 },
          { account: "2900", debit: 0, credit: 10000 },
        ],
      },
      "2027-01-10",
    );
    await expect(abschluss.closeYear(actor, 2026, "2027-01-10")).rejects.toThrow(/7700.*keinen Posten/);
    const stand = await abschluss.jahresabschluss(2026, "2027-01-10");
    expect(stand.issues).toContainEqual({ tone: "fehler", text: expect.stringMatching(/7700.*keinen Posten/) });
    expect(await sql`select * from year_closings`).toEqual([]);
  });
});
