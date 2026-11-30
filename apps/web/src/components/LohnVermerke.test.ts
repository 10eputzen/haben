import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LohnVermerke } from "./LohnVermerke.tsx";

vi.mock("../server/functions/lohn.ts", () => ({ saveLohnVermerkeFn: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: vi.fn() }) }));

const karte = (zeitraeume: number) =>
  renderToStaticMarkup(
    createElement(LohnVermerke, {
      id: "m1",
      vermerke: Array.from({ length: zeitraeume }, (_, i) => ({
        von: `20${String(10 + Math.floor(i / 12))}-${String((i % 12) + 1).padStart(2, "0")}`,
        bis: null,
        grund: "extern" as const,
      })),
    }),
  );

describe("Zeitraum hinzufügen bei der Höchstzahl (#2233)", () => {
  it("bei 50 Zeiträumen fehlt der Knopf, an seiner Stelle steht die Grenze", () => {
    expect(karte(50)).not.toContain("Zeitraum hinzufügen");
    expect(karte(50)).toContain(">Höchstens 50 Zeiträume.</p>");
  });

  it("darunter steht der Knopf, ohne den Satz", () => {
    expect(karte(49)).toContain("Zeitraum hinzufügen</button>");
    expect(karte(49)).not.toContain("Höchstens 50 Zeiträume.");
  });
});
