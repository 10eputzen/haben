import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LeseAnfrage } from "../../lese-route.ts";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";
import { scanPdf, textPdf } from "./test-text-pdf.ts";

vi.mock("../../rollen.ts", () => ({ pruefeZugriff: async () => ({ role: "inhaber" }) }));

/* Seiten eines Belegs aus der Ablage für die Vorschau (#2155). Alle Daten sind erfunden. */

const PNG = [0x89, 0x50, 0x4e, 0x47];

interface Prozess {
  pid: number;
  eltern: number;
  befehl: string;
}

/** Aus /proc/<pid>: hinter dem Namen in Klammern stehen Zustand und Elternprozess (proc_pid_stat(5)) */
function ausProc(pid: string): Prozess | null {
  try {
    const nachName = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ").at(-1) ?? "";
    // Ein beendeter Prozess hat keine Befehlszeile mehr
    return { pid: Number(pid), eltern: Number(nachName.split(" ")[1]), befehl: readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ") };
  } catch {
    // Zwischen Auflisten und Lesen beendet
    return null;
  }
}

function ausPs(zeile: string): Prozess | null {
  const [, pid, eltern, befehl] = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(zeile) ?? [];
  return befehl === undefined ? null : { pid: Number(pid), eltern: Number(eltern), befehl };
}

/** Kindprozesse dieses Testprozesses, die für die Vorschau PDFs lesen. ps fehlt im Dev-Container, /proc auf dem Mac */
function pdfProzesse(): number[] {
  const alle = existsSync("/proc/self/stat")
    ? readdirSync("/proc")
        .filter((name) => /^\d+$/.test(name))
        .map(ausProc)
    : execFileSync("ps", ["-A", "-o", "pid=,ppid=,command="], { encoding: "utf8" }).split("\n").map(ausPs);
  return alle.filter((prozess) => prozess?.eltern === process.pid && /pdf.*worker/.test(prozess.befehl)).map((prozess) => prozess?.pid ?? 0);
}

describe.skipIf(!testDatabaseUrl)("Seiten eines Belegs aus der Ablage (Postgres, #2155)", () => {
  let documents: typeof import("./documents.ts");
  let belege: typeof import("./belegseiten.ts");
  let sql: postgres.Sql;
  const actor = "test-user";

  beforeAll(async () => {
    sql = await setupTestDb();
    documents = await import("./documents.ts");
    belege = await import("./belegseiten.ts");
    await leeren(sql)`truncate journal_lines, journal_entries, document_splits, document_amounts, documents, company cascade`;
    await sql`insert into company (id, name) values (1, 'Testfirma')`;
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  it("zeigt die Seiten eines PDF-Belegs; ein Bild oder ein unbekannter Beleg hat keine", async () => {
    const pdf = await documents.uploadDocument(actor, { bytes: textPdf(["Nordlicht Hosting\nRechnung NL-900123"]), filename: "nordlicht.pdf" });
    const jpeg = await documents.uploadDocument(actor, {
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 7, 7, 95]),
      filename: "quittung.jpg",
    });
    expect(await belege.belegSeitenAngaben(pdf.id)).toMatchObject({ ok: true, seiten: 1 });
    expect([...((await belege.belegSeitenbild(pdf.id, 1, 600))?.bytes ?? []).slice(0, 4)]).toEqual(PNG);
    expect((await belege.belegSeitentext(pdf.id, 1))?.lines.at(-1)?.words.map((wort) => wort.text)).toEqual(["Rechnung", "NL-900123"]);

    const unbekannt = "00000000-0000-4000-8000-000000000000";
    for (const id of [jpeg.id, unbekannt]) {
      expect(await belege.belegSeitenAngaben(id)).toBeNull();
      expect(await belege.belegSeitenbild(id, 1, 600)).toBeNull();
      expect(await belege.belegSeitentext(id, 1)).toBeNull();
    }
  }, 30_000);

  it("liefert eine Seite über /api/belegseite als Bild, das der Browser nicht speichert; was es nicht gibt, ist nicht gefunden", async () => {
    const { Route } = await import("../../../routes/api/belegseite/$id.$nr.ts");
    const { handlers } = Route.options.server as { handlers: { GET: (args: LeseAnfrage<"id" | "nr">) => Promise<Response> } };
    const pdf = await documents.uploadDocument(actor, { bytes: textPdf(["Seite eins", "Seite zwei"]), filename: "zwei-seiten.pdf" });
    const scan = await documents.uploadDocument(actor, { bytes: scanPdf(), filename: "scan.pdf" });
    const abruf = (nr: string, breite?: string, id = pdf.id) =>
      handlers.GET({
        request: new Request(`http://localhost/api/belegseite/${id}/${nr}${breite === undefined ? "" : `?breite=${breite}`}`),
        params: { id, nr },
      });

    const seite = await abruf("2", "1000");
    expect(seite.status).toBe(200);
    expect(Object.fromEntries(seite.headers)).toMatchObject({
      "content-type": "image/png",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    });
    expect([...new Uint8Array(await seite.arrayBuffer()).slice(0, 4)]).toEqual(PNG);
    // Ohne Angabe die kleinste Breite
    expect((await abruf("1")).status).toBe(200);
    // Ein Scan kommt als JPEG und sagt das auch: Der Browser rät den Typ nicht (nosniff)
    const gescannt = await abruf("1", "600", scan.id);
    expect(gescannt.headers.get("content-type")).toBe("image/jpeg");
    expect([...new Uint8Array(await gescannt.arrayBuffer()).slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);

    const gibtEsNicht = [
      ["3", "600"],
      ["0", "600"],
      ["1,5", "600"],
      ["1", "2401"],
      ["1", "0"],
      ["1", "breit"],
    ] as const;
    for (const [nr, breite] of gibtEsNicht) expect((await abruf(nr, breite)).status, `Seite ${nr}, Breite ${breite}`).toBe(404);
    expect((await abruf("1", "600", "keine-uuid")).status).toBe(404);
  }, 30_000);

  it("beendet beim Herunterfahren den Prozess, der PDFs liest: Laufende und wartende Seiten hielten den Server sonst am Leben", async () => {
    const pdf = await documents.uploadDocument(actor, { bytes: textPdf(["Herunterfahren 4711"]), filename: "herunterfahren.pdf" });
    expect(await belege.belegSeitenAngaben(pdf.id)).toMatchObject({ ok: true, seiten: 1 });
    expect(pdfProzesse()).toHaveLength(1);

    // Im Build bringt das Bundle der Nitro-Plugins eine eigene Kopie der Module mit (wie bei db/index.ts)
    vi.resetModules();
    const { default: plugin } = await import("../../plugins/belegseiten.ts");
    const beimSchliessen: (() => unknown)[] = [];
    plugin({ hooks: { hook: (name: string, hook: () => unknown) => name === "close" && beimSchliessen.push(hook) } } as never);
    for (const hook of beimSchliessen) await hook();

    await expect.poll(pdfProzesse, { timeout: 5000 }).toEqual([]);
  }, 30_000);
});
