import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Link als <a>, mit Ziel und Suche in href, damit der Test die Adresse sieht (wie Ledger.test.ts)
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search }: { children: ReactNode; to: string; search?: Record<string, string> }) =>
    createElement("a", { href: `${to}${search ? `?${new URLSearchParams(search)}` : ""}` }, children),
}));
import { KeineZahlung, ZahlungZeilen, type Zahlung } from "./Zahlungen.tsx";

const bank: Zahlung = { id: "a1", date: "2026-09-20", amount: 11_900, via: "bank", cashNumber: null, transactionId: "t1", reversed: false };
const bar: Zahlung = { id: "c1", date: "2026-09-15", amount: 2_380, via: "bar", cashNumber: 2, transactionId: null, reversed: false };
const zeilen = (zahlungen: Zahlung[], rolle: string) => renderToStaticMarkup(createElement(() => ZahlungZeilen({ zahlungen, rolle })));
const leer = (rolle: string) => renderToStaticMarkup(createElement(KeineZahlung, { rolle }));
/** Sichtbarer Text ohne Auszeichnung, Leerzeichen wie formatEuro (geschützt) als normale */
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s/g, " ");

describe("Karte „Zahlungen“ an Rechnung und Beleg (#2187)", () => {
  it("Inhaber: Bank auf den Umsatz in allen Konten, bar auf das Kassenbuch, ohne Zahlung in den Bankabgleich", () => {
    const html = zeilen([bank, bar], "inhaber");
    expect(html).toContain('<a href="/bank?umsatz=t1&amp;konto=alle&amp;filter=alle">Bank</a> am 20.09.2026');
    expect(html).toContain('<a href="/kasse">Kassenbuch Nr. 2</a>');
    expect(text(html)).toContain("119,00 €");
    expect(leer("inhaber")).toContain('<a href="/bank">Bankabgleich</a>');
  });

  it("Steuerberatung: Bank und Kasse sieht sie nicht, alles bleibt Text", () => {
    const html = zeilen([bank, bar], "steuerberatung");
    expect(html).not.toContain("<a ");
    expect(text(html)).toContain("Bank am 20.09.2026");
    expect(html).toContain("Kassenbuch Nr. 2");
    expect(leer("steuerberatung")).not.toContain("<a ");
    expect(leer("steuerberatung")).toContain("Bankabgleich");
  });

  it("Aufgehobene Bankzahlung und stornierte Barzahlung: durchgestrichen, mit Vermerk statt Betrag (an der Rechnung)", () => {
    const html = zeilen(
      [
        { ...bank, reversed: true },
        { ...bar, reversed: true },
      ],
      "inhaber",
    );
    expect(html.match(/line-through/g)).toHaveLength(2);
    expect(html).toContain("aufgehoben");
    expect(html).toContain("storniert");
    expect(text(html)).not.toContain("119,00 €");
  });
});
