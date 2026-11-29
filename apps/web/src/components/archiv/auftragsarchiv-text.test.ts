import { describe, expect, it } from "vitest";
import { auftragsarchivText } from "./auftragsarchiv-text.ts";

/* Der Satz über archivierte Auftragsdokumente im Umzug, mit Einzahl (#2108) */
describe("auftragsarchivText", () => {
  it("steht bei einem Dokument in der Einzahl", () => {
    expect(auftragsarchivText(1, 0)).toBe("1 Auftragsdokument archiviert; 0 ohne PDF.");
    expect(auftragsarchivText(1, 1)).toBe("1 Auftragsdokument archiviert; 1 ohne PDF.");
  });

  it("nennt mehrere in der Mehrzahl", () => {
    expect(auftragsarchivText(12, 3)).toBe("12 Auftragsdokumente archiviert; 3 ohne PDF.");
  });
});
