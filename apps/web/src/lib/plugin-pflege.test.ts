import { describe, expect, it } from "vitest";
import { pflegeText } from "./plugin-pflege.ts";

describe("pflegeText (#2824)", () => {
  it("nennt wer, Stand und Tag der Prüfung", () => {
    expect(pflegeText({ wer: "@name", stand: "offiziell", geprueft: "2026-12-09" })).toBe(
      "Gepflegt von @name (Maintainer-Team), zuletzt geprüft am 09.12.2026",
    );
    expect(pflegeText({ wer: "@jemand", stand: "mitwirkende", geprueft: "2026-01-31" })).toBe(
      "Gepflegt von @jemand (Mitwirkende), zuletzt geprüft am 31.01.2026",
    );
  });
});
