import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Ablauf } from "./Ablauf.tsx";

const SCHRITTE = ["Eins", "Zwei", "Drei"] as const;
const html = (props: { schritt: number | null; erledigt?: boolean[]; satz?: string | null }) =>
  renderToStaticMarkup(createElement(Ablauf, { label: "Ablauf", schritte: SCHRITTE, satz: null, ...props }));
const eintraege = (markup: string) => [...markup.matchAll(/<li([^>]*)>(.*?)<\/li>/g)].map(([, attribute, inhalt]) => ({ attribute, inhalt }));

describe("Ablauf (DESIGN.md, Ablauf)", () => {
  it("markiert den aktuellen Schritt und hakt die davor ab, mit Wort für Screenreader", () => {
    const [eins, zwei, drei] = eintraege(html({ schritt: 2 }));
    expect(eins!.attribute).toContain('class="ablauf-erledigt"');
    expect(eins!.inhalt).toContain("(erledigt)");
    expect(zwei!.attribute).toContain('aria-current="step"');
    expect(zwei!.inhalt).not.toContain("(erledigt)");
    expect(drei!.attribute).not.toContain("aria-current");
    expect(drei!.inhalt).toContain(">3<");
  });

  it("hakt bei null alles ab, ohne aktuellen Schritt", () => {
    const markup = html({ schritt: null });
    expect(markup.match(/\(erledigt\)/g)).toHaveLength(3);
    expect(markup).not.toContain("aria-current");
  });

  it("lässt einen früheren Schritt offen und hakt einen späteren ab, wenn die Seite es je Schritt sagt", () => {
    const [eins, zwei, drei] = eintraege(html({ schritt: 2, erledigt: [true, false, true] }));
    expect(eins!.inhalt).toContain("(erledigt)");
    expect(zwei!.attribute).toContain('aria-current="step"');
    expect(zwei!.inhalt).not.toContain("(erledigt)");
    expect(drei!.inhalt).toContain("(erledigt)");
  });

  it("zeigt den Satz nur, wenn es einen gibt", () => {
    expect(html({ schritt: 1, satz: "Du zahlst 10,00 €." })).toContain('<p class="ablauf-satz">Du zahlst 10,00 €.</p>');
    expect(html({ schritt: 1 })).not.toContain("ablauf-satz");
  });
});
