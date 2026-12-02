import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

describe.skipIf(!testDatabaseUrl)("Kostenstellen (PostgreSQL, #313)", () => {
  let sql: postgres.Sql;
  let kostenstellen: typeof import("./index.ts");
  let db: typeof import("../../db/index.ts").db;
  const actor = "test-kostenstelle";

  beforeAll(async () => {
    sql = await setupTestDb();
    kostenstellen = await import("./index.ts");
    ({ db } = await import("../../db/index.ts"));
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    await leeren(sql)`truncate cost_centers cascade`;
  });

  it("prüft die DATEV-Kennung und hält KOST1 und KOST2 getrennt", async () => {
    const { CostCenterError, createCostCenter, listCostCenters } = kostenstellen;
    await expect(createCostCenter(actor, { dimension: "kost1", code: "A-1", name: "Fahrzeug A" })).rejects.toBeInstanceOf(CostCenterError);
    await expect(createCostCenter(actor, { dimension: "kost1", code: "X".repeat(37), name: "Fahrzeug A" })).rejects.toBeInstanceOf(CostCenterError);
    await expect(createCostCenter(actor, { dimension: "kost1", code: "KFZ_A", name: " " })).rejects.toThrow(/Name/);
    await expect(createCostCenter(actor, { dimension: "kost1", code: "KFZ_A", name: "F".repeat(81) })).rejects.toThrow(/Name/);
    const kost1 = await createCostCenter(actor, { dimension: "kost1", code: " KFZ_A ", name: "Fahrzeug A" });
    const kost2 = await createCostCenter(actor, { dimension: "kost2", code: "KFZ_A", name: "Innenauftrag A" });
    expect(await listCostCenters()).toEqual([
      { id: kost1, dimension: "kost1", code: "KFZ_A", name: "Fahrzeug A", archivedAt: null },
      { id: kost2, dimension: "kost2", code: "KFZ_A", name: "Innenauftrag A", archivedAt: null },
    ]);
  });

  it("legt eine Kennung auch bei gleichzeitigem Speichern nur einmal an", async () => {
    const { CostCenterError, createCostCenter, listCostCenters } = kostenstellen;
    const input = { dimension: "kost1", code: "KFZ_A", name: "Fahrzeug A" } as const;
    const results = await Promise.allSettled([createCostCenter(actor, input), createCostCenter(actor, input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(CostCenterError);
    expect(await listCostCenters()).toHaveLength(1);
  });

  it("löst alte Zuordnungen auch nach Archivierung auf und lässt keine neue Zuordnung zu", async () => {
    const { createCostCenter, listCostCenters, loadCostCenterCodes, renameCostCenter, setCostCenterArchived } = kostenstellen;
    const id = await createCostCenter(actor, { dimension: "kost1", code: "KFZ_A", name: "Fahrzeug A" });
    const assignment = { kost1Id: id };
    await renameCostCenter(actor, id, "Fahrzeug A · Archiv");
    await setCostCenterArchived(actor, id, true);
    await setCostCenterArchived(actor, id, true);
    expect(await listCostCenters()).toMatchObject([{ code: "KFZ_A", name: "Fahrzeug A · Archiv", archivedAt: expect.any(Date) }]);
    await expect(loadCostCenterCodes(db, assignment)).rejects.toThrow(/archiviert/);
    expect(await loadCostCenterCodes(db, assignment, { previous: assignment })).toEqual({ kost1: "KFZ_A", kost2: null });
    expect(await loadCostCenterCodes(db, assignment, { allowArchived: true })).toEqual({ kost1: "KFZ_A", kost2: null });
    await expect(loadCostCenterCodes(db, { kost2Id: id }, { allowArchived: true })).rejects.toThrow(/KOST1/);
    await expect(loadCostCenterCodes(db, { kost1Id: "00000000-0000-4000-8000-000000000001" })).rejects.toThrow(/nicht gefunden/);
    await setCostCenterArchived(actor, id, false);
    expect(await loadCostCenterCodes(db, assignment)).toEqual({ kost1: "KFZ_A", kost2: null });
    const log = await sql`select action, actor from audit_log where table_name = 'cost_centers' and row_id = ${id} order by id`;
    expect(log).toEqual([
      { action: "INSERT", actor },
      { action: "UPDATE", actor },
      { action: "UPDATE", actor },
      { action: "UPDATE", actor },
    ]);
  });

  it("hält Kennung und Dimension auch bei unmittelbaren Datenbankzugriffen stabil", async () => {
    const id = await kostenstellen.createCostCenter(actor, { dimension: "kost1", code: "KFZ_A", name: "Fahrzeug A" });
    await expect(sql`update cost_centers set code = 'KFZ_B' where id = ${id}`).rejects.toThrow();
    await expect(sql`update cost_centers set dimension = 'kost2' where id = ${id}`).rejects.toThrow();
    await expect(sql`delete from cost_centers where id = ${id}`).rejects.toThrow();
    await expect(sql`truncate cost_centers`).rejects.toThrow();
  });
});
