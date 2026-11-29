import { describe, expect, it } from "vitest";
import { eigenerSatz, SATZ_VORGABE } from "./beleg-platzhalter.ts";

// Eigener Satz unter der Summe aus den Firmendaten (#1211): gespeichert wird nur, was von der Vorgabe abweicht
describe("eigenerSatz", () => {
  it("nimmt einen eigenen Satz mit Platzhaltern, getrimmt und in einer Zeile", () => {
    expect(eigenerSatz("  Bitte zahle {betrag}\nbis zum   {faellig}. ", "rechnung")).toBe("Bitte zahle {betrag} bis zum {faellig}.");
  });

  it("speichert die Vorgabe und ein leeres Feld als leer, damit eine spätere Vorgabe ankommt", () => {
    expect(eigenerSatz(SATZ_VORGABE.rechnung, "rechnung")).toBe("");
    expect(eigenerSatz(` ${SATZ_VORGABE.angebot}\n`, "angebot")).toBe("");
    expect(eigenerSatz("   ", "angebot")).toBe("");
  });

  it("vergleicht mit der Vorgabe der eigenen Belegart", () => {
    expect(eigenerSatz(SATZ_VORGABE.angebot, "rechnung")).toBe(SATZ_VORGABE.angebot);
  });

  it("hat als Vorgabe die bisherigen Sätze mit den Platzhaltern für Fälligkeit und Gültigkeit", () => {
    expect(SATZ_VORGABE).toEqual({
      rechnung: "Bitte überweisen Sie den Betrag bis zum {faellig} unter Angabe der Rechnungsnummer.",
      angebot: "Dieses Angebot gilt bis zum {gueltig}. Wir freuen uns auf Ihren Auftrag.",
    });
  });
});
