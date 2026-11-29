import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

// Blättern auf der Belegseite in der Reihenfolge der Liste, in SQL (#2118); mit vielen Belegen in belegliste.test.ts
describe.skipIf(!testDatabaseUrl)("documentNavigation (Postgres)", () => {
  let sql: postgres.Sql;
  let navigation: typeof import("./navigation.ts");
  /** Name → id */
  const id: Record<string, string> = {};

  beforeAll(async () => {
    sql = await setupTestDb();
    navigation = await import("./navigation.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  /** Belege in der Reihenfolge der Liste: der erste zuletzt hochgeladen */
  async function belege(...zeilen: [name: string, status: "neu" | "gebucht"][]) {
    await leeren(sql)`truncate document_cancellations, document_splits, document_amounts, documents cascade`;
    for (const k of Object.keys(id)) delete id[k];
    for (const [i, [name, status]] of zeilen.entries()) {
      const [row] = await sql<{ id: string }[]>`insert into documents (sha256, filename, mime_type, size, status, uploaded_at)
        values (${name}, ${`${name}.pdf`}, 'application/pdf', 1, ${status}, timestamptz '2026-11-01 12:00' - ${`${i} minutes`}::interval)
        returning id`;
      id[name] = row!.id;
    }
  }

  /** Wie documentNavigation, mit Namen statt ids */
  async function nav(name: string) {
    const n = await navigation.documentNavigation(id[name] ?? "00000000-0000-4000-8000-000000000000");
    const nameOf = (v: string | null) => (v === null ? null : (Object.keys(id).find((k) => id[k] === v) ?? v));
    return { ...n, previousId: nameOf(n.previousId), nextId: nameOf(n.nextId), nextOpenId: nameOf(n.nextOpenId) };
  }

  beforeEach(async () => {
    await belege(["a", "neu"], ["b", "neu"], ["c", "neu"], ["d", "gebucht"]);
  });

  it("liefert Position und Nachbarn in der Reihenfolge der Liste", async () => {
    expect(await nav("b")).toEqual({ position: 2, total: 4, previousId: "a", nextId: "c", nextOpenId: "c" });
  });

  it("hat am Anfang keinen vorigen und am Ende keinen nächsten Beleg", async () => {
    expect(await nav("a")).toMatchObject({ previousId: null, nextId: "b" });
    expect(await nav("d")).toMatchObject({ previousId: "c", nextId: null });
  });

  it("sucht den nächsten offenen Beleg nach dem aktuellen und beginnt am Ende wieder vorn", async () => {
    expect((await nav("c")).nextOpenId).toBe("a");
    expect((await nav("d")).nextOpenId).toBe("a");
  });

  it("schlägt den Beleg selbst nie als nächsten offenen vor", async () => {
    await belege(["a", "neu"], ["d", "gebucht"]);
    expect((await nav("a")).nextOpenId).toBeNull();
  });

  it("kommt mit einem Beleg zurecht, den es nicht gibt", async () => {
    expect(await nav("x")).toEqual({ position: 0, total: 4, previousId: null, nextId: null, nextOpenId: "a" });
  });
});
