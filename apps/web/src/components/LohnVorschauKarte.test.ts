import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { einstellungAus, LohnVorschauKarte, lohnMeldung, wahlAus, wahlText } from "./LohnVorschauKarte.tsx";

vi.mock("../server/functions/liquiditaet.ts", () => ({ saveLiquiditaetLohn: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: vi.fn() }) }));

const karte = (schalter: { einstellung: boolean | null; automatisch: boolean; mitarbeiter: boolean }, aendern: boolean) =>
  renderToStaticMarkup(createElement(LohnVorschauKarte, { schalter, aendern }));

describe("Lohn in der Vorschau: Karte (#1381)", () => {
  it("fehlt ohne Mitarbeiter, solange der Schalter auf automatisch steht", () => {
    expect(karte({ einstellung: null, automatisch: false, mitarbeiter: false }, true)).toBe("");
    expect(karte({ einstellung: false, automatisch: false, mitarbeiter: false }, true)).toContain("Lohn in der Vorschau");
  });

  it("bietet dem Inhaber Automatisch mit dem, was gerade gilt, An und Aus; gewählt ist die Einstellung", () => {
    const html = karte({ einstellung: true, automatisch: false, mitarbeiter: true }, true);
    expect(html).toContain('<option value="auto">Automatisch (jetzt aus)</option>');
    expect(html).toContain('<option value="an" selected="">An</option>');
    expect(html).toContain('<option value="aus">Aus</option>');
    expect(html).toContain("automatisch an, sobald eine Abrechnung in Haben festgeschrieben ist");
  });

  it("übersetzt Einstellung und Wahl in beide Richtungen", () => {
    expect(([null, true, false] as const).map(wahlAus)).toEqual(["auto", "an", "aus"]);
    expect((["auto", "an", "aus"] as const).map(einstellungAus)).toEqual([null, true, false]);
    expect(karte({ einstellung: false, automatisch: true, mitarbeiter: true }, true)).toContain('<option value="aus" selected="">Aus</option>');
  });

  it("zeigt der Steuerberatung die Wahl als Text", () => {
    const html = karte({ einstellung: null, automatisch: true, mitarbeiter: true }, false);
    expect(html).toContain("Automatisch (jetzt an)");
    expect(html).not.toContain("<select");
  });

  it("sagt nach dem Speichern, ob die Vorschau mit oder ohne Löhne rechnet", () => {
    expect(lohnMeldung(null, true)).toBe("Gespeichert. Die Vorschau rechnet mit den Löhnen.");
    expect(lohnMeldung(false, true)).toBe("Gespeichert. Die Vorschau rechnet ohne Löhne.");
    expect(lohnMeldung(true, false)).toBe("Gespeichert. Die Vorschau rechnet mit den Löhnen.");
    expect(lohnMeldung(null, false)).toBe("Gespeichert. Die Vorschau rechnet ohne Löhne.");
    expect(wahlText("auto", true)).toBe("Automatisch (jetzt an)");
  });
});
