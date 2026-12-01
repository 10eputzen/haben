import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AmazonAbruf } from "./AmazonAbruf.tsx";
import type { ImportMessage } from "./BankImportMeldungen.tsx";

vi.mock("../server/functions/amazon.ts", () => ({
  saveAmazonSpConnectionFn: vi.fn(),
  removeAmazonSpConnectionFn: vi.fn(),
  amazonDatenabrufStartenFn: vi.fn(),
  amazonDatenabrufStandFn: vi.fn(),
  amazonDatenabrufAbbrechenFn: vi.fn(),
}));
vi.mock("../server/functions/bank-csv.ts", () => ({ importBankCsv: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null, useRouter: () => ({ invalidate: vi.fn() }) }));
import { AmazonAbrufOben, AmazonSpApiCard } from "./AmazonSpApiCard.tsx";

const data = { configured: true, keyHint: "AB12", updatedAt: null, konten: 1 } as Parameters<typeof AmazonSpApiCard>[0]["data"];

/** Ein laufender Abruf, gestartet an `quelle` */
const abruf = (quelle: AmazonAbruf["quelle"]): AmazonAbruf => ({
  laeuft: true,
  stand: {
    laeuft: true,
    gestartet: "2026-11-29T15:00:00.000Z",
    phase: "laden",
    nummer: 1,
    gesamt: 3,
    wartenBis: null,
    zuletzt: null,
    abbrechenAngefragt: false,
    meldungen: [],
  } as AmazonAbruf["stand"],
  quelle,
  abbrechenAngefragt: false,
  start: vi.fn(),
  abbrechen: vi.fn(),
  meldungenSchliessen: vi.fn(),
});

const render = (quelle: AmazonAbruf["quelle"]) =>
  renderToStaticMarkup(createElement(AmazonSpApiCard, { data, abruf: abruf(quelle), meldungen: [], onCloseMeldungen: () => {} }));

/*
 * Maintainer-Prüfung #2042, Punkt 2: eine Statuszeile je Seite. Startet der Abruf an der Zeile unter Verbindungen
 * (quelle „seite“), steht die Statuszeile oben im Bereich „Automatischer Abruf“; der Abschnitt darf sie nicht noch einmal zeigen.
 */
describe("AmazonSpApiCard: eine Statuszeile je Seite (#2042)", () => {
  it("im Abschnitt gestartet: Statuszeile im Abschnitt", () => {
    expect(render("abschnitt")).toContain("Report 1 von 3 …");
  });

  it("an der Zeile gestartet: keine zweite Statuszeile im Abschnitt", () => {
    expect(render("seite")).not.toContain("Report 1 von 3 …");
  });

  // Nach dem Neuladen während eines Laufs weiß die Seite nicht, wo er gestartet wurde (quelle null). Der Abschnitt ist
  // dann eingeklappt; der Fortschritt gehört nach oben, nicht in den Abschnitt.
  it("nach dem Neuladen: keine Statuszeile im eingeklappten Abschnitt", () => {
    expect(render(null)).not.toContain("Report 1 von 3 …");
  });
});

/*
 * Seite Verbindungen: oben (AmazonAbrufOben) und im Abschnitt zusammen genau eine Statuszeile und jede Meldung einmal,
 * gleich wo der Abruf gestartet wurde. Unbekannt wo (null, nach dem Neuladen) steht beides oben.
 */
describe("Seite Verbindungen: Fortschritt des Amazon-Abrufs genau einmal (#2042)", () => {
  const meldungen: ImportMessage[] = [{ tone: "ok", text: "Abrechnung 4711 übernommen." }];
  const seite = (quelle: AmazonAbruf["quelle"]) => {
    const oben = renderToStaticMarkup(createElement(AmazonAbrufOben, { abruf: abruf(quelle), meldungen, onCloseMeldungen: () => {} }));
    const abschnitt = renderToStaticMarkup(createElement(AmazonSpApiCard, { data, abruf: abruf(quelle), meldungen, onCloseMeldungen: () => {} }));
    return { oben, abschnitt };
  };
  const anzahl = (html: string, text: string) => html.split(text).length - 1;

  it.each([
    [null, "oben"],
    ["seite", "oben"],
    ["abschnitt", "abschnitt"],
  ] as const)("gestartet %s: Statuszeile und Meldung nur %s", (quelle, wo) => {
    const { oben, abschnitt } = seite(quelle);
    const dort = wo === "oben" ? oben : abschnitt;
    expect(anzahl(oben + abschnitt, "Report 1 von 3 …")).toBe(1);
    expect(anzahl(oben + abschnitt, "Abrechnung 4711 übernommen.")).toBe(1);
    expect(dort).toContain("Report 1 von 3 …");
    expect(dort).toContain("Abrechnung 4711 übernommen.");
  });

  it("oben mit Abbrechen, weil der Abschnitt eingeklappt sein kann", () => {
    expect(seite(null).oben).toContain("Abbrechen");
  });
});
