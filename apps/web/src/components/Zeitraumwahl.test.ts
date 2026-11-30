import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search, ...rest }: { children: ReactNode; to: string; params?: Record<string, string>; search?: Record<string, unknown> }) => {
    const pfad = Object.entries(params ?? {}).reduce((p, [name, wert]) => p.replace(`$${name}`, wert), to);
    const suche = new URLSearchParams(Object.entries(search ?? {}).map(([k, v]) => [k, String(v)])).toString();
    return createElement("a", { href: suche ? `${pfad}?${suche}` : pfad, ...rest }, children);
  },
}));
import { JahrAuswahl, MonatAuswahl, ZeitraumAuswahl, Zeitraumwahl } from "./Zeitraumwahl.tsx";

const noop = () => {};
/** Ziel eines Pfeils; der Test prüft die Adresse, nicht die Typen der Routen */
const ziel = (link: Record<string, unknown>) => link as never;

function zeichne(props: Parameters<typeof Zeitraumwahl>[0]) {
  return renderToStaticMarkup(createElement(Zeitraumwahl, props));
}

describe("Zeitraumwahl", () => {
  it("steht als benannte Navigation mit Pfeilen, die ihr Ziel nennen, um die Auswahl", () => {
    const html = zeichne({
      label: "Zeitraum wählen",
      zurueck: { label: "Vorquartal 2. Quartal 2026", link: ziel({ to: "/umsatzsteuer/zm/$quartal", params: { quartal: "2026-Q2" } }) },
      vor: { label: "Folgequartal 4. Quartal 2026", link: ziel({ to: "/umsatzsteuer/zm/$quartal", params: { quartal: "2026-Q4" } }) },
      children: createElement(ZeitraumAuswahl, {
        label: "Quartal",
        wert: "2026-Q3",
        optionen: [
          { value: "2026-Q3", label: "3. Quartal 2026" },
          { value: "2026-Q2", label: "2. Quartal 2026" },
        ],
        onWahl: noop,
      }),
    });
    expect(html).toMatch(/^<nav class="zeitraum-wahl" aria-label="Zeitraum wählen">/);
    expect(html).toContain('<a href="/umsatzsteuer/zm/2026-Q2" class="btn btn-ghost btn-icon" aria-label="Vorquartal 2. Quartal 2026"');
    expect(html).toContain('href="/umsatzsteuer/zm/2026-Q4"');
    // Pfeil, Auswahl, Pfeil: in dieser Reihenfolge erreicht sie auch die Tastatur
    expect(html.indexOf("Vorquartal")).toBeLessThan(html.indexOf("<select"));
    expect(html.indexOf("<select")).toBeLessThan(html.indexOf("Folgequartal"));
    // Der Feldname bleibt für Screenreader, zu sehen ist der Zeitraum im Titel
    expect(html).toContain('class="field-label visually-hidden"');
    expect(html).toMatch(/<option value="2026-Q3" selected="">3. Quartal 2026<\/option>/);
  });

  it("hält ohne Ziel den Platz des Pfeils frei", () => {
    const html = zeichne({
      label: "Jahr wählen",
      zurueck: null,
      vor: { label: "Folgejahr 2001", link: ziel({ to: "/kasse", search: { jahr: 2001 } }) },
      children: createElement(JahrAuswahl, { jahr: 2000, jahre: [2000], onWahl: noop }),
    });
    expect(html).toContain('<span class="zeitraum-wahl-leer" aria-hidden="true"></span>');
    expect(html).not.toContain("Vorjahr");
    expect(html).toContain('href="/kasse?jahr=2001"');
  });

  it("kennzeichnet Pfeile und Auswahllisten, damit der Fokus nach dem Neuaufbau der Seite dasselbe Element findet", () => {
    const html = zeichne({
      label: "Monat wählen",
      fokus: "lohn-monat",
      zurueck: { label: "Vormonat Oktober 2026", link: ziel({ to: "/lohn", search: { jahr: 2026, monat: 10 } }) },
      vor: { label: "Folgemonat Dezember 2026", link: ziel({ to: "/lohn", search: { jahr: 2026, monat: 12 } }) },
      children: [
        createElement(MonatAuswahl, { key: "m", monat: 11, onWahl: noop }),
        createElement(JahrAuswahl, { key: "j", jahr: 2026, jahre: [2026, 2025], onWahl: noop }),
      ],
    });
    expect(html.match(/data-fokus="[^"]+"/g)).toEqual(['data-fokus="zurueck"', 'data-fokus="Monat"', 'data-fokus="Jahr"', 'data-fokus="vor"']);
  });

  it("sperrt das Jahr auf Wunsch, etwa für einen freien Zeitraum", () => {
    const html = renderToStaticMarkup(createElement(JahrAuswahl, { jahr: 2026, jahre: [2026], onWahl: noop, disabled: true }));
    expect(html).toMatch(/<select[^>]* disabled=""/);
  });
});
