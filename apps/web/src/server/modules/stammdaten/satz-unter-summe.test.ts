import { SATZ_VORGABE } from "@haben/core";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/* Eigener Satz unter der Summe in den Firmendaten (#1211): leer oder die Vorgabe heißt Vorgabe. Daten erfunden. */
describe.skipIf(!testDatabaseUrl)("Zahlungssatz und Schlusssatz speichern (Postgres, #1211)", () => {
  let sql: postgres.Sql;
  let company: typeof import("./company.ts");
  let guard: typeof import("../auswertungen/settings-guard.ts");
  const today = "2026-11-29";

  beforeAll(async () => {
    sql = await setupTestDb();
    company = await import("./company.ts");
    guard = await import("../auswertungen/settings-guard.ts");
    await sql`insert into company(id, strasse, plz, ort) values (1, 'Lindenstraße 12', '10969', 'Berlin') on conflict (id) do nothing`;
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  const gespeichert = async () => (await sql`select zahlungssatz, schlusssatz_angebot from company`)[0];
  const mit = async (werte: Record<string, unknown>) => company.companySchema.safeParse({ ...(await company.loadCompany()), ...werte });
  const speichern = async (werte: Record<string, unknown>) => guard.saveCompany("test-user", (await mit(werte)).data!, today);

  it("speichert eigene Sätze getrimmt in einer Zeile und leert sie wieder", async () => {
    await speichern({ zahlungssatz: " Bitte zahle {betrag}\nbis {faellig}. ", schlusssatzAngebot: "Gilt bis {gueltig}." });
    expect(await gespeichert()).toEqual({ zahlungssatz: "Bitte zahle {betrag} bis {faellig}.", schlusssatz_angebot: "Gilt bis {gueltig}." });
    await speichern({ zahlungssatz: "", schlusssatzAngebot: "" });
    expect(await gespeichert()).toEqual({ zahlungssatz: "", schlusssatz_angebot: "" });
  });

  it("speichert die unveränderte Vorgabe als leer", async () => {
    await speichern({ zahlungssatz: SATZ_VORGABE.rechnung, schlusssatzAngebot: SATZ_VORGABE.angebot });
    expect(await gespeichert()).toEqual({ zahlungssatz: "", schlusssatz_angebot: "" });
  });

  it("lehnt Sätze über 300 Zeichen ab; Leerraum, der beim Speichern wegfällt, zählt nicht", async () => {
    expect((await mit({ zahlungssatz: `  ${"x".repeat(300)}\n` })).data?.zahlungssatz).toBe("x".repeat(300));
    const lang = "x".repeat(301);
    expect((await mit({ zahlungssatz: lang })).error?.issues.map((issue) => issue.path.join("."))).toEqual(["zahlungssatz"]);
    expect((await mit({ schlusssatzAngebot: lang })).error?.issues.map((issue) => issue.path.join("."))).toEqual(["schlusssatzAngebot"]);
  });

  it("lässt die Sätze unverändert, wenn sie fehlen, etwa in einer Einstellungsdatei vor #1211", async () => {
    await speichern({ zahlungssatz: "Zahlbar bis {faellig}.", schlusssatzAngebot: "Gilt bis {gueltig}." });
    const { zahlungssatz: _z, schlusssatzAngebot: _s, ...ohne } = await company.loadCompany();
    await guard.saveCompany("test-user", company.companySchema.parse(ohne), today);
    expect(await gespeichert()).toEqual({ zahlungssatz: "Zahlbar bis {faellig}.", schlusssatz_angebot: "Gilt bis {gueltig}." });
  });
});
