import { describe, expect, it } from "vitest";
import { BELEG_SUCHE_HOECHSTENS, beleglisteSchema, belegSucheSenden, filterBelege, sortiere, sucheBelege } from "./belegliste.ts";

const documents = [
  { id: "a", status: "neu" as const },
  { id: "b", status: "gebucht" as const },
  { id: "c", status: "gebucht" as const, cancelledOn: "2026-01-02" },
];

describe("filterBelege", () => {
  it("zeigt ohne Filter alle Belege", () => {
    expect(filterBelege(documents, undefined)).toEqual(documents);
  });

  it("„Zu prüfen“ zeigt nur ungebuchte Belege", () => {
    expect(filterBelege(documents, "pruefen").map((d) => d.id)).toEqual(["a"]);
  });

  it("„Gebucht“ zeigt auch stornierte Belege, die im Code gebucht bleiben", () => {
    expect(filterBelege(documents, "gebucht").map((d) => d.id)).toEqual(["b", "c"]);
  });

  it("liefert bei keinem Treffer eine leere Liste", () => {
    expect(filterBelege([documents[0]!], "gebucht")).toEqual([]);
  });
});

describe("sucheBelege", () => {
  const belege = [
    { id: "n", supplierName: "Nordlicht GmbH", invoiceNumber: "NL-1", filename: "a.jpg", gross: 11_900, status: "neu" as const },
    { id: "c", supplierName: "Codewerk", invoiceNumber: null, filename: "Rechnung-7.pdf", gross: 5_000, status: "gebucht" as const },
  ];

  it("findet nach Lieferant, Belegnummer und Dateiname ohne auf Groß- und Kleinschreibung zu achten", () => {
    expect(sucheBelege(belege, "nordlicht")).toEqual([belege[0]]);
    expect(sucheBelege(belege, "NL-1")).toEqual([belege[0]]);
    expect(sucheBelege(belege, "rechnung-7")).toEqual([belege[1]]);
  });

  it("findet nach dem Betrag", () => {
    expect(sucheBelege(belege, "119,00")).toEqual([belege[0]]);
  });

  it("lässt ein leeres Suchfeld alles zeigen", () => {
    expect(sucheBelege(belege, "  ")).toEqual(belege);
  });

  it("sucht nur unter dem gewählten Filter", () => {
    expect(sucheBelege(filterBelege(belege, "pruefen"), "Codewerk")).toEqual([]);
  });

  it("nimmt die Belege dazu, die der Server über Positionsbeschreibung oder Notiz gefunden hat", () => {
    expect(sucheBelege(belege, "Objekt Nord", new Set(["c"]))).toEqual([belege[1]]);
    expect(sucheBelege(filterBelege(belege, "pruefen"), "Objekt Nord", new Set(["c"]))).toEqual([]);
  });
});

describe("sortiere", () => {
  const zeile = (id: string, gross: number, documentDate: string | null, supplierName = "") => ({
    id,
    gross,
    documentDate,
    supplierName,
    filename: `${id}.pdf`,
    category: null,
    splitCount: 0,
    status: "neu" as const,
    extractionStatus: "fertig" as const,
    cancelledOn: null,
  });
  // In der Reihenfolge des Servers: zuletzt hochgeladen zuerst
  const rows = [zeile("a", 500, "2026-03-01", "Zeta"), zeile("b", 900, null, "Äpfel"), zeile("c", 500, "2026-01-15", "Beta")];

  it("lässt ohne Spalte die Reihenfolge des Servers", () => {
    expect(sortiere(rows, undefined, "ab", "SKR03")).toBe(rows);
  });

  it("sortiert nach Brutto und lässt Gleichstände in der Reihenfolge des Servers", () => {
    expect(sortiere(rows, "brutto", "auf", "SKR03").map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(sortiere(rows, "brutto", "ab", "SKR03").map((r) => r.id)).toEqual(["b", "a", "c"]);
  });

  it("stellt Belege ohne Datum absteigend ans Ende und sortiert Lieferanten nach deutscher Schreibweise", () => {
    expect(sortiere(rows, "datum", "ab", "SKR03").map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(sortiere(rows, "lieferant", "auf", "SKR03").map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
});

describe("belegSucheSenden", () => {
  it("sucht im Browser, solange alle Treffer geladen sind", () => {
    expect(belegSucheSenden("tele", "", true)).toBeNull();
  });

  it("schickt sonst Getipptes und Geleertes an die Adresse, aber nichts, was dort schon steht", () => {
    expect(belegSucheSenden("tele", "", false)).toBe("tele");
    expect(belegSucheSenden("", "tele", false)).toBe("");
    expect(belegSucheSenden("tele", "tele", false)).toBeNull();
    // Ohne Tippen gilt die Adresse, etwa aus der Schnellsuche
    expect(belegSucheSenden(null, "tele", false)).toBeNull();
  });
});

describe("beleglisteSchema", () => {
  it("kürzt eine zu lange Suche aus der Adresse still, statt die Seite scheitern zu lassen", () => {
    const lang = `${"a".repeat(BELEG_SUCHE_HOECHSTENS)}überzählig`;
    expect(beleglisteSchema.parse({ suche: lang })).toEqual({ suche: "a".repeat(BELEG_SUCHE_HOECHSTENS) });
    expect(beleglisteSchema.parse({ suche: "Telekom", status: "pruefen" })).toEqual({ suche: "Telekom", status: "pruefen" });
  });

  it("lehnt unbekannte Filter und Spalten weiter ab", () => {
    expect(beleglisteSchema.safeParse({ sort: "betrag" }).success).toBe(false);
  });
});
