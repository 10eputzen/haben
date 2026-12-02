import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: vi.fn() }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("../server/functions/kostenstellen.ts", () => ({
  archiveCostCenterFn: vi.fn(),
  createCostCenterFn: vi.fn(),
  renameCostCenterFn: vi.fn(),
}));

import { CostCentersCard } from "./CostCentersCard.tsx";

describe("Kostenstellen in den Einstellungen (#313)", () => {
  it("bietet beide DATEV-Felder an und behält KOST1 als Vorgabe", () => {
    const form = renderToStaticMarkup(createElement(CostCentersCard, { costCenters: [] }));
    expect(form).toContain('value="kost1" selected=""');
    expect(form).toContain('value="kost2"');
  });

  it("zeigt gleiche Kennungen in beiden Dimensionen mit eindeutig benannten Aktionen", () => {
    const gleicheKennung = { code: "001", archivedAt: null };
    const costCenters = [
      { ...gleicheKennung, id: "projekt", name: "Projekt", dimension: "kost1" },
      { ...gleicheKennung, id: "standort", name: "Standort", dimension: "kost2" },
    ] as const;
    const card = renderToStaticMarkup(createElement(CostCentersCard, { costCenters: [...costCenters] }));
    expect(card).toContain("KOST1 · 001");
    expect(card).toContain("KOST2 · 001");
    expect(card).toContain('aria-label="Kostenstelle KOST1 001 archivieren"');
    expect(card).toContain('aria-label="Kostenstelle KOST2 001 archivieren"');
  });
});
