import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/*
 * Übersicht der Tastenkürzel (#2453) als Markup. Der FormDialog hängt sich nur im Browser an den body und nur geöffnet;
 * hier steht sein Inhalt direkt im Markup. Öffnen mit `?`, Esc und Fokus prüft e2e/befehlspalette.spec.ts.
 */
const ort = vi.hoisted(() => ({ pfad: "/" }));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => string }) => select({ location: { pathname: ort.pfad } }),
}));
vi.mock("./FormDialog.tsx", () => ({
  FormDialog: ({ title, children }: { title: string; children: ReactNode }) => createElement("div", { "data-dialog": title }, children),
}));

const { TastenkuerzelDialog } = await import("./TastenkuerzelDialog.tsx");

const hinweis = (pfad: string) => {
  ort.pfad = pfad;
  const html = renderToStaticMarkup(createElement(TastenkuerzelDialog));
  return (html.match(/<p class="small muted">(.*?)<\/p>/)?.[1] ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

describe("Übersicht der Tastenkürzel: Hinweis zu Eingabefeldern (#2453)", () => {
  // Aus dem TDD-Review #2495: Ohne den Filter nennte der Hinweis Strg+Enter auf jeder Seite
  it("nennt Strg+Enter nur auf der Belegseite, sonst nur Strg+K", () => {
    expect(hinweis("/bank")).toBe("Im Eingabefeld wirkt außer fett, kursiv und unterstrichen nur Strg K .");
    expect(hinweis("/belege/0b9f4a52-6f0e-4c1e-9a43-2d7f5c1e8a10")).toBe(
      "Im Eingabefeld wirken außer fett, kursiv und unterstrichen nur Strg K und Strg Enter .",
    );
  });
});
