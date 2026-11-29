import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

/*
 * Die Regel steht in keine-nackte-tabelle.grit und läuft mit `bun run lint` (biome.jsonc, plugins). Hier wird sie an kleinen
 * Beispielen geprüft: Biome liest die Datei im Repo, weil es Plugins nur dort mit der Konfiguration lädt.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));
const probe = fileURLToPath(new URL(`zz-probe-${process.pid}.tsx`, import.meta.url));

afterAll(() => rmSync(probe, { force: true }));

/** Meldungen der Regeln für diesen Quelltext: Zahl der Fehler im Ergebnis von `biome lint` */
function findings(source: string): number {
  writeFileSync(probe, `export const A = () => (\n  <>\n    ${source}\n  </>\n);\n`);
  const result = spawnSync("bun", ["--bun", "biome", "lint", "--only=plugin", probe], { cwd: root, encoding: "utf8", timeout: 60_000 });
  return Number(/Found (\d+) error/.exec(`${result.stdout}${result.stderr}`)?.[1] ?? 0);
}

describe("Breite Tabellen nur über ScrollTable oder ScrollBox", () => {
  it.each([
    ['<table className="report-table"><tbody /></table>', "report-table"],
    ['<table className="report-table liq-posten" aria-label="Posten"><tbody /></table>', "mit weiterer Klasse"],
    ['<table className="data-table" />', "data-table selbstschließend"],
    ['<table className={jahr ? "report-table open-table" : "report-table"}><tbody /></table>', "berechnete Klasse"],
    ['<div className="card"><table className="report-table"><tbody /></table></div>', "in einer Karte"],
    ['<div className="table-scroll"><ScrollTable className="report-table" /></div>', "eigener Rahmen um ScrollTable"],
    ['<div className="table-scroll weitere" />', "eigener Rahmen mit weiterer Klasse"],
    ['<ScrollTable className="data-table"><tbody /></ScrollTable>', "data-table als ScrollTable, scrollt nie selbst"],
  ])("meldet %s (%s)", (source) => {
    expect(findings(source)).toBe(1);
  });

  it("meldet eigenen Rahmen und Tabelle darin doppelt", () => {
    expect(findings('<div className="table-scroll"><table className="data-table"><tbody /></table></div>')).toBe(2);
  });

  it.each([
    ['<ScrollTable className="report-table"><tbody /></ScrollTable>', "ScrollTable"],
    ['<ScrollBox label="Buchungen"><table className="data-table"><tbody /></table></ScrollBox>', "in ScrollBox"],
    ['<ScrollBox label="Posten"><div><table className="report-table open-table" /></div></ScrollBox>', "tiefer in ScrollBox"],
    ['<table className="report-table stack-table"><tbody /></table>', "wird am Handy zu Karten"],
    ['<table className="euer-table"><tbody /></table>', "andere Tabelle"],
    ['<div className="table-scroller" />', "andere Klasse mit table-scroll im Namen"],
    ['{/* biome-ignore lint/plugin: passt immer */}\n    <table className="report-table"><tbody /></table>', "mit Begründung ausgenommen"],
  ])("lässt %s zu (%s)", (source) => {
    expect(findings(source)).toBe(0);
  });
});
