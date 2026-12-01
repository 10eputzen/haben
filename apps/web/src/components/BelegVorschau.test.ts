import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BelegVorschau } from "./BelegVorschau.tsx";

const html = (mimeType: string, filename = "beleg.pdf") => renderToStaticMarkup(createElement(BelegVorschau, { beleg: { id: "b1", mimeType, filename } }));

describe("Vorschau eines Belegs, auf der Belegseite und auf der Bankseite (#2187)", () => {
  it("PDF im Rahmen von PdfVorschau mit „PDF öffnen“", () => {
    expect(html("application/pdf")).toContain('class="doc-preview"');
    expect(html("application/pdf")).toContain('href="/api/beleg/b1"');
  });

  it("Bild als Bild, mit dem Dateinamen als Alternativtext", () => {
    expect(html("image/jpeg", "quittung.jpg")).toBe('<img class="doc-image" src="/api/beleg/b1" alt="Beleg quittung.jpg"/>');
  });

  it("XML und HEIC: keine Vorschau, aber die Datei zum Öffnen", () => {
    expect(html("application/xml", "rechnung.xml")).toContain("Für XML-Rechnungen gibt es keine Vorschau.");
    expect(html("image/heic", "foto.heic")).toContain("Für dieses Format gibt es keine Vorschau.");
    expect(html("image/heic", "foto.heic")).toContain('href="/api/beleg/b1"');
  });
});
