import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pluginFehler } from "@haben/import";
import { describe, expect, it } from "vitest";
import { LEGACY_SOURCES } from "../../db/schema.ts";
import { umzugsPluginModule } from "./umzug-plugins.ts";

const readmeNeben = (pfad: string) => existsSync(fileURLToPath(new URL(`${dirname(pfad)}/README.md`, import.meta.url)));

describe("Umzugs-Plugins aus den Ordnern (#2824)", () => {
  it("findet WISO und prüft Kennung und README jedes Plugins", () => {
    const module = umzugsPluginModule();
    expect(Object.keys(module).map((pfad) => pfad.replace(/.*\/umzug\//, ""))).toContain("wiso/plugin.ts");
    expect(pluginFehler(module, (p) => p.id, readmeNeben)).toEqual([]);
  });

  it("jede Kennung ist eine Quelle im Archiv (LEGACY_SOURCES)", () => {
    for (const { default: plugin } of Object.values(umzugsPluginModule())) expect(LEGACY_SOURCES).toContain(plugin.id);
  });
});
