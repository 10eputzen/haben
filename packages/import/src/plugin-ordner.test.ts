import { describe, expect, it } from "vitest";
import { pluginFehler } from "./plugin-ordner.ts";

const mitReadme = () => true;
const pruefe = (module: Record<string, unknown>, hatReadme = mitReadme) => pluginFehler(module, (p) => p.id, hatReadme);

describe("pluginFehler (#2824)", () => {
  it("lässt ein Plugin mit passender Kennung und README durch", () => {
    expect(pruefe({ "./wiso/plugin.ts": { default: { id: "wiso" } } })).toEqual([]);
  });

  it("meldet eine Kennung, die nicht zum Ordner passt", () => {
    expect(pruefe({ "../../umzug/wiso/plugin.ts": { default: { id: "wiso-csv" } } })).toEqual([
      "../../umzug/wiso/plugin.ts: Kennung „wiso-csv“ passt nicht zum Ordner „wiso“",
    ]);
  });

  it("meldet eine fehlende README", () => {
    expect(pruefe({ "./wiso/plugin.ts": { default: { id: "wiso" } } }, () => false)).toEqual(["./wiso/plugin.ts: README.md im Ordner fehlt"]);
  });

  it("meldet ein Modul ohne default", () => {
    expect(pruefe({ "./leer/plugin.ts": {} })).toEqual(["./leer/plugin.ts: kein Plugin als default exportiert"]);
  });
});
