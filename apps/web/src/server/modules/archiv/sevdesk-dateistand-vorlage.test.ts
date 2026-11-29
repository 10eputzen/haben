import { unzipSync } from "fflate";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import antworten from "../../../../../../packages/import/test-fixtures/sevdesk/buchhaltung-1.0/beleg-aus-vorlage.json";
import { setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { json, sevdeskFakeFetch } from "./test-sevdesk-api.ts";

/*
 * #472: Dateistand der Belege aus einer Vorlage wiederkehrender Belege (RV). Schritt 3 übernimmt den Beleg ohne `document`
 * und hält „ohne Datei“ fest, bevor Schritt 5 die Vorlage abruft; die Zeile behauptet deshalb nichts über die Vorlage.
 * Hängt Schritt 5 die Datei der Vorlage an, folgt eine Zeile „nachgeladen“, damit die jüngste Zeile stimmt, auch für Belege
 * aus einem früheren Lauf ohne Stand. Belegansicht, Abgleich und lexoffice/dateistand.csv zeigen denselben Stand. Ein
 * zweiter Lauf schreibt keine weitere Zeile.
 */

const { vorlage, beleg } = antworten as unknown as { vorlage: Record<string, unknown>; beleg: Record<string, unknown> };
const TOKEN = "0123456789abcdef0123456789abcdef";
const HOCHGELADEN = "2024-03-15T12:00:00+01:00";
const ausVorlage = (id: string, create: string) => ({
  ...beleg,
  id,
  create,
  description: `B-${id}`,
  voucherDate: "2024-04-15T00:00:00+02:00",
  origin: { id: "ID_1", objectName: "Voucher" },
});

describe.skipIf(!testDatabaseUrl)("sevDesk: Dateistand der Belege aus einer Vorlage (Postgres)", () => {
  let sql: postgres.Sql;
  let sevdesk: typeof import("./sevdesk.ts");
  let archiv: typeof import("./umzug-abgleich.ts") & typeof import("./umzug-belege.ts");
  let exporter: typeof import("./export.ts");

  const idOf = async (lexofficeId: string) => String((await sql`select id from lexoffice_vouchers where lexoffice_id = ${lexofficeId}`)[0]!.id);
  const history = async (lexofficeId: string) =>
    (await sql`select s.state, s.role, s.source_file_id as "sourceFileId", s.message from legacy_file_states s
      join lexoffice_vouchers v on v.id = s.voucher_id where v.lexoffice_id = ${lexofficeId} order by s.created_at, s.id`) as unknown as Record<
      string,
      string | null
    >[];
  const run = async () => {
    const id = await sevdesk.startSevdeskImport("test-user", { wait: true });
    const [row] = await sql`select error, progress from lexoffice_imports where id = ${id}`;
    expect(row!.error).toBeNull();
    expect((row!.progress as { failed: unknown[] }).failed).toEqual([]);
  };

  beforeAll(async () => {
    sql = await setupTestDb();
    sevdesk = await import("./sevdesk.ts");
    archiv = { ...(await import("./umzug-abgleich.ts")), ...(await import("./umzug-belege.ts")) };
    exporter = await import("./export.ts");
    const importPkg = await import("@haben/import");
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, kontenrahmen, versteuerung, rechtsform)
      values (1, 'Nordlicht', 'Hafenallee 3', '28217', 'Bremen', 'rechnung@example.com', '60/145/12345', 'HB', 'SKR03', 'ist', 'einzelunternehmen')`;
    // Beleg aus einem früheren Lauf vor #345: ohne Datei und ohne Stand
    const [run1] = await sql`insert into lexoffice_imports (source, status, progress) values ('sevdesk', 'fertig', '{}') returning id`;
    const frueher = ausVorlage("ID_503", "2024-04-15T12:00:00+02:00");
    const archivieren = async (raw: Record<string, unknown>) =>
      String(
        (
          await sql`insert into lexoffice_vouchers (lexoffice_id, source, import_id, type, direction, number, date, status, net, tax, gross, taxes, categories, payment, raw)
      values (${`voucher/${String(raw.id)}`}, 'sevdesk', ${run1!.id}, 'purchaseinvoice', 'ausgabe', ${`B-${String(raw.id)}`}, '2024-04-15', 'paid', 100, 0, 100,
      '[{"rate":0,"net":100,"tax":0}]', '[]', '{"status":"paid","openAmount":0,"paidDate":"2024-04-15","items":[]}', ${JSON.stringify(raw)}::jsonb) returning id`
        )[0]!.id,
      );
    await archivieren(frueher);
    // Früher gescheiterter Abruf einer später in sevDesk hochgeladenen eigenen Datei; der Beleg steht nicht mehr in der Liste
    const gescheitert = await archivieren(ausVorlage("ID_504", "2024-04-15T12:00:00+02:00"));
    await sql`insert into legacy_file_states (voucher_id, import_id, state, role, source_file_id, message, created_by)
      values (${gescheitert}, ${run1!.id}, 'abruf_fehlgeschlagen', 'anhang', 'ID_604', 'Datei ID_604 fehlt: Serverfehler', 'test-user')`;
    // Von Hand ohne Datei bestätigt, ebenfalls nicht mehr in der Liste
    const bestaetigt = await archivieren(ausVorlage("ID_505", "2024-04-15T12:00:00+02:00"));
    await sql`insert into legacy_file_states (voucher_id, state, message, created_by) values (${bestaetigt}, 'bestaetigt_ohne_datei', 'geprüft', 'test-user')`;
    sevdesk.setSevdeskClientFactory(
      (o) =>
        new importPkg.SevdeskClient({
          ...o,
          minIntervalMs: 0,
          maxRetries: 0,
          sleep: async () => {},
          fetch: sevdeskFakeFetch(({ path, method, list }) => {
            expect(method).toBe("GET");
            switch (path) {
              case "/Voucher":
                // ID_501 nach dem Hochladen der Datei an der Vorlage angelegt, ID_502 davor
                return list([vorlage, ausVorlage("ID_501", "2024-04-15T12:00:00+02:00"), ausVorlage("ID_502", "2024-03-01T12:00:00+01:00"), frueher]);
              case "/Voucher/ID_1":
                return json({ objects: [vorlage] });
              case "/Document/ID_5":
                return json({ objects: [{ id: "ID_5", objectName: "Document", create: HOCHGELADEN, update: HOCHGELADEN }] });
              case "/Document/ID_5/download": {
                const content = Buffer.from("%PDF-1.4\n% Vorlage\n").toString("base64");
                return json({ objects: { base64Encoded: true, content, filename: "vertrag.pdf", mimetype: "application/pdf" } });
              }
            }
          }),
        }),
    );
    await sevdesk.saveSevdeskKey("test-user", TOKEN);
    await run();
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  it("behauptet beim Übernehmen nichts über die Vorlage und hält das Anhängen ihrer Datei als neue Zeile fest", async () => {
    const nachgeladen = { state: "nachgeladen", role: "vorlage", sourceFileId: "ID_5", message: "Datei aus der Vorlage ID_1 nachgeladen." };
    const offen = { state: "ohne_datei", role: null, sourceFileId: null, message: "sevDesk nennt keine Datei; der Beleg stammt aus der Vorlage ID_1." };
    expect(await history("voucher/ID_501")).toEqual([offen, nachgeladen]);
    // vor dem Hochladen angelegt: die Vorlage liefert keine Datei, der Stand bleibt offen
    expect(await history("voucher/ID_502")).toEqual([offen]);
    // früherer Lauf ohne Stand: nur die Zeile zum Anhängen
    expect(await history("voucher/ID_503")).toEqual([nachgeladen]);
  });

  it("lässt einen offenen Abruffehler und eine Bestätigung als jüngste Zeile stehen, auch wenn die Datei der Vorlage dazukommt", async () => {
    expect((await history("voucher/ID_504")).map((s) => s.state)).toEqual(["abruf_fehlgeschlagen"]);
    expect((await history("voucher/ID_505")).map((s) => s.state)).toEqual(["bestaetigt_ohne_datei"]);
    expect((await archiv.legacyVoucherDetail(await idOf("voucher/ID_504")))!.fileState.status).toBe("abruf_fehlgeschlagen");
    expect((await archiv.legacyVoucherDetail(await idOf("voucher/ID_505")))!.fileState.status).toBe("ohne_datei_bestaetigt");
  });

  it("zeigt in Belegansicht, Abgleich und Export denselben Stand", async () => {
    for (const id of ["voucher/ID_501", "voucher/ID_503"]) {
      const detail = (await archiv.legacyVoucherDetail(await idOf(id)))!;
      expect(detail.fileState.status).toBe("vollstaendig");
      expect(detail.fileState.history.at(-1)).toMatchObject({ state: "nachgeladen", message: "Datei aus der Vorlage ID_1 nachgeladen." });
      // die Datei nennt die Belegansicht „aus der Vorlage“, nicht nachgeladen; das sagt der Verlauf
      expect(detail.files).toEqual([expect.objectContaining({ role: "vorlage", reloadedAt: null })]);
    }
    expect((await archiv.legacyVoucherDetail(await idOf("voucher/ID_502")))!.fileState.status).toBe("ohne_datei_offen");
    const year = (await archiv.reconciliation()).years.find((y) => y.year === 2024)!;
    expect(year.checks.find((c) => c.label === "Jeder Beleg hat eine Datei")!.detail).toBe(
      "1 Abruf fehlgeschlagen, 1 laut sevDesk ohne Datei, nicht bestätigt, 1 ohne Datei (bestätigt)",
    );

    const chunks: Uint8Array[] = [];
    for await (const chunk of exporter.exportYear(2024, new Date("2026-11-29T10:00:00Z"))) chunks.push(chunk);
    const verlauf = new TextDecoder().decode(unzipSync(Buffer.concat(chunks))["lexoffice/dateistand.csv"]);
    const zeilen = verlauf.split("\n").filter((z) => z.includes("ID_501"));
    expect(zeilen).toHaveLength(2);
    expect(zeilen[1]).toContain("Datei nachgeladen");
    expect(zeilen[1]).toContain("vorlage");
    expect(zeilen[1]).toContain("ID_5");
    expect(verlauf).not.toContain("lieferte keine passende");
  });

  it("schreibt beim zweiten Lauf keine weitere Zeile", async () => {
    const before = await sql`select id from legacy_file_states order by id`;
    await run();
    expect(await sql`select id from legacy_file_states order by id`).toEqual(before);
  });
});
