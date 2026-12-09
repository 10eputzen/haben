import { describe, expect, it } from "vitest";
import { pluginFehler } from "./plugin-pflege.ts";

const pflege = { wer: "@name", stand: "offiziell", geprueft: "2026-12-09" };
const pruefe = (module: Record<string, unknown>) => pluginFehler(module, (p) => p.id);

describe("pluginFehler (#2824)", () => {
  it("lässt ein vollständiges Plugin durch", () => {
    expect(pruefe({ "./wiso/plugin.ts": { default: { id: "wiso", pflege } } })).toEqual([]);
  });

  it("meldet fehlende Pflege", () => {
    expect(pruefe({ "./wiso/plugin.ts": { default: { id: "wiso" } } })).toEqual([
      expect.stringMatching(/^\.\/wiso\/plugin\.ts: pflege fehlt oder ist ungültig/),
    ]);
  });

  it("meldet „geprueft“, das kein Datum ist", () => {
    for (const geprueft of ["09.12.2026", "2026-13-01", "gestern", 20261209]) {
      expect(pruefe({ "./wiso/plugin.ts": { default: { id: "wiso", pflege: { ...pflege, geprueft } } } }), String(geprueft)).toEqual([
        expect.stringMatching(/pflege fehlt oder ist ungültig \(geprueft: /),
      ]);
    }
  });

  it("meldet einen unbekannten Stand und ein „wer“ ohne @", () => {
    expect(pruefe({ "./a/plugin.ts": { default: { id: "a", pflege: { ...pflege, stand: "fremd", wer: "name" } } } })[0]).toMatch(
      /stand: .*wer: |wer: .*stand: /,
    );
  });

  it("meldet eine Kennung, die nicht zum Ordner passt", () => {
    expect(pruefe({ "../../umzug/wiso/plugin.ts": { default: { id: "wiso-csv", pflege } } })).toEqual([
      "../../umzug/wiso/plugin.ts: Kennung „wiso-csv“ passt nicht zum Ordner „wiso“",
    ]);
  });

  it("meldet ein Modul ohne default", () => {
    expect(pruefe({ "./leer/plugin.ts": {} })).toEqual(["./leer/plugin.ts: kein Plugin als default exportiert"]);
  });
});
