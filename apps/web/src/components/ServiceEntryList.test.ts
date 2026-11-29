import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ServiceEntryRow } from "./ServiceEntryForm.tsx";
import { LeistungsZeile } from "./ServiceEntryList.tsx";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));

/* Zeiteintrag auf einer Rechnung (#2110): Statt gesperrter Knöpfe mit dem Grund nur im title fehlen sie, die Zeile sagt, was zu tun ist */

const eintrag = (rechnung: Partial<ServiceEntryRow>) =>
  ({
    id: "e1",
    workedOn: "2026-11-02",
    description: "Konzept Datenmodell",
    project: "",
    minutes: 90,
    billableMinutes: null,
    nonBillable: false,
    hourlyRateCents: 9500,
    invoiceId: null,
    invoiceNumber: null,
    ...rechnung,
  }) as unknown as ServiceEntryRow;
const zeile = (e: ServiceEntryRow) =>
  renderToStaticMarkup(createElement(LeistungsZeile, { e, kunde: "Rheinpixel GmbH", bearbeiten: () => {}, loeschen: () => {} }));

describe("LeistungsZeile", () => {
  it("offen: Bearbeiten und Löschen", () => {
    const html = zeile(eintrag({}));
    expect(html).toContain(">Bearbeiten</button>");
    expect(html).toContain(">Löschen</button>");
  });

  it("auf einem Rechnungsentwurf: keine Knöpfe, der Satz nennt das Löschen des Entwurfs", () => {
    const html = zeile(eintrag({ invoiceId: "r1" }));
    expect(html).not.toContain("<button");
    expect(html).toContain('<a>Rechnungsentwurf</a><span class="muted">: zum Ändern den Entwurf löschen</span>');
  });

  it("auf einer festgeschriebenen Rechnung: keine Knöpfe, der Satz nennt das Storno", () => {
    const html = zeile(eintrag({ invoiceId: "r1", invoiceNumber: "RE-2026-0007" }));
    expect(html).not.toContain("<button");
    expect(html).toContain('<a>Rechnung RE-2026-0007</a><span class="muted">: zum Ändern die Rechnung stornieren</span>');
  });
});
