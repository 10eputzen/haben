import { describe, expect, it } from "vitest";
import type { AccountableVoucher } from "@haben/import";
import { categoryFor } from "./accountable-mapping.ts";

const voucher = (account: string, text: string): AccountableVoucher => ({ account, text, category: null }) as unknown as AccountableVoucher;

describe("Kategorie aus dem Stapel von Accountable: Geschenke (#2474)", () => {
  it("Konto 4635 sind nicht abziehbare Geschenke", () => {
    expect(categoryFor(voucher("4635", "Präsentkorb"))).toBe("geschenkeNichtAbziehbar");
  });

  it.each([
    ["Geschenke über 50 €", "geschenkeNichtAbziehbar"],
    ["Geschenke nicht abzugsfähig", "geschenkeNichtAbziehbar"],
    ["Geschenke an Kunden", "geschenke"],
  ])("unbekanntes Konto, Text „%s“: %s", (text, kategorie) => {
    expect(categoryFor(voucher("9999", text))).toBe(kategorie);
  });
});
