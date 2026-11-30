import { describe, expect, it } from "vitest";
import { zeigtZahlungen } from "./zahlungen-karte.ts";

describe("Karte „Zahlungen“ am Beleg (#2187)", () => {
  const gebucht = new Date("2026-09-15T10:00:00Z");

  it("gebucht über das Geschäftskonto oder bar: ja", () => {
    expect(zeigtZahlungen({ lockedAt: gebucht, payment: "bank" }, false)).toBe(true);
    expect(zeigtZahlungen({ lockedAt: gebucht, payment: "kasse" }, false)).toBe(true);
  });

  it("Entwurf, Storno und privat oder vom Gesellschafter Bezahltes: nein", () => {
    expect(zeigtZahlungen({ lockedAt: null, payment: "bank" }, false)).toBe(false);
    expect(zeigtZahlungen({ lockedAt: gebucht, payment: "bank" }, true)).toBe(false);
    expect(zeigtZahlungen({ lockedAt: gebucht, payment: "kasse" }, true)).toBe(false);
    expect(zeigtZahlungen({ lockedAt: gebucht, payment: "privat" }, false)).toBe(false);
  });
});
