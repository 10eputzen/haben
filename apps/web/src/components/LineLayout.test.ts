import { describe, expect, it } from "vitest";
import { aloneInBundle } from "./LineLayout.tsx";

// Hinweis an Positionen ohne Preis (#2084): allein in ihrer Pauschale nennt die E-Rechnung ihren Betrag

const zeile = (hidePrice: boolean, valid = true, layout: { heading?: string; subtotalAfter?: boolean } = {}) => ({
  taxRate: 1900,
  unitPrice: 10_000,
  hidePrice,
  valid,
  heading: "",
  subtotalAfter: false,
  ...layout,
});

describe("aloneInBundle", () => {
  it("nennt die Position, die als einzige ohne Preis in ihrem Paket steht", () => {
    expect(aloneInBundle([zeile(true), zeile(true, true, { subtotalAfter: true }), zeile(true), zeile(false)])).toEqual(new Set([2]));
  });

  it("rechnet wie beim Speichern ohne unvollständige Positionen", () => {
    // Die zweite fällt beim Speichern weg; dann steht die erste allein in ihrer Pauschale
    expect(aloneInBundle([zeile(true), zeile(true, false)])).toEqual(new Set([0]));
  });
});
