import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Nur die Positionen, die die Vorschau an den Server gibt: Server-Funktion und Blatt bleiben draußen
const gerendert: { lines: { description: string; heading: string; subtotalAfter: boolean; hidePrice: boolean }[] }[] = [];
vi.mock("../server/functions/invoices.ts", () => ({ renderDocumentPreview: () => undefined }));
vi.mock("./RenderedSheet.tsx", () => ({
  RenderedSheet: ({ input }: { input: (typeof gerendert)[number] }) => {
    gerendert.push(input);
    return null;
  },
}));

const { InvoiceEditorPreview } = await import("./InvoiceEditorPreview.tsx");

const zeile = (description: string, layout: { heading?: string; subtotalAfter?: boolean; hidePrice?: boolean; valid?: boolean } = {}) => ({
  description,
  detail: "",
  itemNumber: "",
  quantity: 1000,
  unit: "Psch.",
  unitPrice: 80_000,
  taxRate: 1900,
  discount: null,
  kind: null,
  arbeitskosten: false,
  heading: "",
  subtotalAfter: false,
  hidePrice: false,
  valid: true,
  ...layout,
});

describe("Vorschau im Editor (#2084)", () => {
  it("gibt die Gliederung einer unvollständigen Position wie beim Speichern an ihre Nachbarn", () => {
    gerendert.length = 0;
    const input = {
      kind: "rechnung",
      lines: [
        zeile("", { heading: "Paket Website", hidePrice: true, valid: false }),
        zeile("Gestaltung", { hidePrice: true }),
        zeile("Schulung", { subtotalAfter: true, valid: false }),
      ],
    } as unknown as Parameters<typeof InvoiceEditorPreview>[0]["input"];
    renderToStaticMarkup(createElement(InvoiceEditorPreview, { input, alreadyPaid: false, revision: null }));
    expect(gerendert.at(-1)!.lines.map(({ description, heading, subtotalAfter, hidePrice }) => ({ description, heading, subtotalAfter, hidePrice }))).toEqual([
      { description: "Gestaltung", heading: "Paket Website", subtotalAfter: true, hidePrice: true },
    ]);
  });
});
