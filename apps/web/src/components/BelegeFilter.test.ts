import { describe, expect, it } from "vitest";
import { leerSatz } from "./BelegeFilter.tsx";

describe("leerSatz", () => {
  it("nennt mit Filter den Stand des Filters", () => {
    expect(leerSatz("pruefen", true)).toContain("Alles geprüft");
    expect(leerSatz("gebucht", true)).toContain("Noch kein Beleg gebucht");
  });

  it("lässt Nutzer ohne Hochladen nur den kurzen Satz sehen", () => {
    expect(leerSatz(undefined, false)).toBe("Noch keine Belege.");
  });

  it("verspricht keine Auslesung, die ohne KI nicht stattfindet, und kein Ziehen am Handy", () => {
    const satz = leerSatz(undefined, true);
    expect(satz).toContain("Stromrechnung");
    expect(satz).not.toMatch(/liest Haben|liest die Angaben|Ziehe/);
  });
});
