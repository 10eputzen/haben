import { pluginFehler } from "@haben/import";
import { describe, expect, it } from "vitest";
import { LEGACY_SOURCES } from "../../db/schema.ts";
import { umzugsPflege, umzugsPluginModule } from "./umzug-plugins.ts";

describe("Umzugs-Plugins aus den Ordnern (#2824)", () => {
  it("findet WISO und prüft Pflege und Kennung jedes Plugins", () => {
    const module = umzugsPluginModule();
    expect(Object.keys(module).map((pfad) => pfad.replace(/.*\/umzug\//, ""))).toContain("wiso/plugin.ts");
    expect(pluginFehler(module, (p) => p.id)).toEqual([]);
  });

  it("jede Kennung ist eine Quelle im Archiv (LEGACY_SOURCES)", () => {
    for (const id of Object.keys(umzugsPflege())) expect(LEGACY_SOURCES).toContain(id);
  });
});
