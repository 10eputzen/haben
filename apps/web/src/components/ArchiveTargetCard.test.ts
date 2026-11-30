import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ArchiveTargetCard } from "./ArchiveTargetCard.tsx";

vi.mock("../server/functions/ablage.ts", () => ({ deliverArchiveNow: vi.fn(), removeArchiveTarget: vi.fn(), saveArchiveTargetFn: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: vi.fn() }), Link: () => null }));

type Data = Parameters<typeof ArchiveTargetCard>[0]["data"];

const karte = (felder: number) =>
  renderToStaticMarkup(
    createElement(ArchiveTargetCard, {
      data: {
        target: {
          url: "https://archiv.example/api",
          fileField: "file",
          headerName: "Authorization",
          fields: Array.from({ length: felder }, (_, i) => ({ name: `feld${i}`, value: "{nummer}" })),
          file: "original",
          linkTemplate: "",
          enabled: true,
          lastRunAt: null,
        },
        platzhalter: { nummer: "Rechnungsnummer" },
        failed: [],
      } as unknown as Data,
    }),
  );

describe("Feld hinzufügen bei der Höchstzahl (#2233)", () => {
  it("bei 10 Zusatzfeldern fehlt der Knopf, an seiner Stelle steht die Grenze", () => {
    expect(karte(10)).not.toContain("Feld hinzufügen");
    expect(karte(10)).toContain(">Höchstens 10 Zusatzfelder.</p>");
  });

  it("darunter steht der Knopf, ohne den Satz", () => {
    expect(karte(9)).toContain("Feld hinzufügen</button>");
    expect(karte(9)).not.toContain("Höchstens 10 Zusatzfelder.");
  });
});
