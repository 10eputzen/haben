import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { useTextTreffer } from "./use-text-treffer.ts";

// Server als steuerbare Attrappe: Jede Anfrage wartet, bis der Test sie beantwortet
const anfragen: { suche: string; antwort: (ids: string[]) => void }[] = [];
const laden = (suche: string) => new Promise<string[]>((resolve) => anfragen.push({ suche, antwort: resolve }));

let treffer: ReadonlySet<string>;
function Probe({ query, stand }: { query: string; stand: unknown }) {
  treffer = useTextTreffer(query, laden, stand);
  return null;
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const document = { activeElement: null, addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { event: undefined, document, addEventListener: () => {}, removeEventListener: () => {} });
});

const container = {
  nodeType: 1,
  nodeName: "DIV",
  tagName: "DIV",
  namespaceURI: "http://www.w3.org/1999/xhtml",
  addEventListener: () => {},
  removeEventListener: () => {},
  ownerDocument: { addEventListener: () => {}, removeEventListener: () => {} },
} as unknown as HTMLElement;

const tick = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

describe("Treffer aus Texten für die Listen (#2075)", () => {
  it("fragt neu, wenn die Liste neue Daten lädt (KI-Auslesung), und behält bis zur Antwort die alten Treffer", async () => {
    const root = createRoot(container);
    await act(async () => root.render(createElement(Probe, { query: "Objekt Nord", stand: ["vorher"] })));
    await tick(350);
    expect(anfragen.map((a) => a.suche)).toEqual(["Objekt Nord"]);
    await act(async () => anfragen[0]!.antwort(["beleg-1"]));
    expect([...treffer]).toEqual(["beleg-1"]);

    // Die Belegliste lädt alle drei Sekunden neu, solange die Auslesung läuft; die Eingabe bleibt gleich
    await act(async () => root.render(createElement(Probe, { query: "Objekt Nord", stand: ["nachher"] })));
    expect([...treffer]).toEqual(["beleg-1"]);
    await tick(350);
    expect(anfragen.map((a) => a.suche)).toEqual(["Objekt Nord", "Objekt Nord"]);
    await act(async () => anfragen[1]!.antwort(["beleg-1", "beleg-2"]));
    expect([...treffer]).toEqual(["beleg-1", "beleg-2"]);
    await act(async () => root.unmount());
  });
});
