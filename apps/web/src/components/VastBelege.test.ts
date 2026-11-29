import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/functions/annual.ts", () => ({
  activateVastBerechtigung: {},
  fetchVast: {},
  refreshVastBerechtigung: {},
  requestVastBerechtigung: {},
  revokeVastBerechtigung: {},
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => async () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => createElement("a", { href: to }, children),
  useRouter: () => ({ invalidate: async () => {} }),
}));
import { HERSTELLER_ID_DOCS, type ElsterSetup } from "./ElsterSubmit.tsx";
import { VastBelege } from "./VastBelege.tsx";

const ZERTIFIKAT = { filename: "haben.pfx", validUntil: null };
const OHNE_ERIC: ElsterSetup = { mode: "simuliert", herstellerIdConfigured: false, certificate: ZERTIFIKAT };
const OHNE_ID: ElsterSetup = { mode: "eric", herstellerIdConfigured: false, certificate: ZERTIFIKAT };
const BEREIT: ElsterSetup = { mode: "eric", herstellerIdConfigured: true, certificate: ZERTIFIKAT };

const karte = (setup: ElsterSetup) =>
  renderToStaticMarkup(
    createElement(VastBelege, {
      data: {
        ...setup,
        year: 2025,
        vast: {
          belege: [],
          last: null,
          personen: [{ key: "a", name: "Max Mustermann" }],
          pinSaved: false,
          berechtigung: { live: null, test: null, gueltigBisVorschlag: "2027-12-31" },
        },
      } as never,
    }),
  );

describe("Belege von ELSTER je nach Einrichtung (#2156)", () => {
  it("ohne ERiC: simulierter Testabruf mit PIN, gesetztem Testschalter und „Testweise abrufen“ wie bisher", () => {
    const html = karte(OHNE_ERIC);
    expect(html).toContain('aria-label="Belege abrufen"');
    expect(html).toContain("Zertifikats-PIN");
    expect(html).toContain("Nur testweise abrufen");
    expect(html).toContain("Der Testabruf läuft ohne ERiC simuliert und liefert Beispielbelege.");
    expect(html).toContain(">Testweise abrufen</button>");
    expect(html).not.toContain("Hersteller-ID beantragen");
  });

  it("mit ERiC, aber ohne Hersteller-ID: ein Satz mit Link auf die Anleitung, kein PIN-Feld, kein Testschalter, kein Knopf", () => {
    const html = karte(OHNE_ID);
    expect(html).toContain("Zum Abrufen fehlt die eigene Hersteller-ID (ELSTER_HERSTELLER_ID).");
    expect(html).toContain(`<a href="${HERSTELLER_ID_DOCS}" target="_blank" rel="noreferrer">Hersteller-ID beantragen</a>`);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Zertifikats-PIN");
    expect(html).not.toContain("Nur testweise abrufen");
    expect(html).not.toContain("<button");
    // Die Liste der Belege links bleibt
    expect(html).toContain("Noch keine Belege abgeholt.");
  });

  it("mit Hersteller-ID: Abruf wie bisher, der Testschalter lässt sich ausschalten", () => {
    const html = karte(BEREIT);
    expect(html).toContain("Zertifikats-PIN");
    expect(html).toMatch(/<input type="checkbox" checked=""\/>Nur testweise abrufen/);
    expect(html).toContain(">Testweise abrufen</button>");
    expect(html).not.toContain("Hersteller-ID beantragen");
  });
});
