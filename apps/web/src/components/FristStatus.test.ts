import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FristStatus } from "./FristStatus.tsx";

const HEUTE = "2026-11-29";
const status = (datum: string, art: "offen" | "erledigt" | "hinweis" = "offen") =>
  renderToStaticMarkup(createElement(FristStatus, { frist: { datum, status: art }, today: HEUTE }));

describe("Status einer Frist (#2103)", () => {
  it("nach dem Datum „Überfällig“ mit den Tagen seit der Frist, dringend im Ton der Warnung (DESIGN.md › Status)", () => {
    const html = status("2026-11-10");
    expect(html).toContain(">Überfällig<");
    expect(html).toContain("seit 19 Tagen");
    expect(html).toContain("status-warn status-urgent");
  });

  it("am Tag der Frist noch „Offen“, dringend, ab 7 Tagen davor ebenso, vorher ruhig", () => {
    expect(status(HEUTE)).toContain(">Offen<");
    expect(status(HEUTE)).toContain("heute");
    expect(status(HEUTE)).toContain("status-warn status-urgent");
    expect(status("2026-12-06")).toContain("status-warn status-urgent");
    expect(status("2026-12-07")).toContain("status-neutral");
    expect(status("2026-12-07")).not.toContain("status-urgent");
  });

  it("Erledigtes und Hinweise werden nach dem Datum nicht überfällig", () => {
    expect(status("2026-11-10", "erledigt")).toContain(">Erledigt<");
    const hinweis = status("2026-11-10", "hinweis");
    expect(hinweis).toContain(">Hinweis<");
    expect(hinweis).not.toContain("Überfällig");
  });
});
