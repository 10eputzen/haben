import { describe, expect, it } from "vitest";
import { z } from "zod/mini";
import { entwurfNachAdresse, textInAdresse, zaehlerText } from "./ListenFilter.tsx";

describe("Zähler rechts in der Filterleiste (#1974)", () => {
  const buchungen = ["Buchung", "Buchungen"] as const;

  it("nennt ohne Filter die Zahl der Einträge", () => {
    expect(zaehlerText(9, 9, buchungen)).toBe("9 Buchungen");
    expect(zaehlerText(1, 1, buchungen)).toBe("1 Buchung");
  });

  it("nennt mit Filter, wie viele von allen passen", () => {
    expect(zaehlerText(3, 9, buchungen)).toBe("3 von 9 Buchungen");
    expect(zaehlerText(0, 9, buchungen)).toBe("0 von 9 Buchungen");
  });

  it("nimmt nach „von“ den Dativ, wo er anders lautet", () => {
    const belege = ["Beleg", "Belege", "Belegen"] as const;
    expect(zaehlerText(6, 6, belege)).toBe("6 Belege");
    expect(zaehlerText(1, 6, belege)).toBe("1 von 6 Belegen");
    expect(zaehlerText(0, 1, belege)).toBe("0 von 1 Beleg");
  });

  it("schreibt große Zahlen mit Tausenderpunkt", () => {
    expect(zaehlerText(1234, 1234, buchungen)).toBe("1.234 Buchungen");
    expect(zaehlerText(12, 1234, buchungen)).toBe("12 von 1.234 Buchungen");
  });
});

describe("Adresse ändert sich, während getippt wird", () => {
  it("behält weiter Getipptes, wenn der neue Stand vom Feld kam", () => {
    expect(entwurfNachAdresse("mieten", "miete", "miete")).toBe("mieten");
    expect(entwurfNachAdresse("miete", "miete", "miete")).toBeNull();
  });

  it("folgt der Adresse, wenn sie von außen kam, auch während das Feld auf die Pause wartet", () => {
    // „Filter zurücksetzen“ direkt nach dem Tippen
    expect(entwurfNachAdresse("gibt es nicht", "", null)).toBeNull();
    // Zurück auf eine frühere Suche
    expect(entwurfNachAdresse("mieten", "telefon", "miete")).toBeNull();
  });
});

describe("Text eines Filters in der Adresse", () => {
  const schema = z.object({ konto: z.optional(textInAdresse(z.string().check(z.regex(/^\d{1,8}$/)))) });

  it("nimmt eine Zahl, die der Router aus „?konto=1200“ liest, als Text", () => {
    expect(schema.parse({ konto: 1200 })).toEqual({ konto: "1200" });
    expect(schema.parse({ konto: "0420" })).toEqual({ konto: "0420" });
  });

  it("prüft den Text danach wie gewohnt", () => {
    expect(() => schema.parse({ konto: "12a" })).toThrow();
  });
});
