import { germanDay } from "@haben/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatDayMonth } from "../../lib/format.ts";
import { VatStatus, type VatStatusFacts } from "./VatStatus.tsx";

const inTagen = (n: number) => {
  const tag = new Date(`${germanDay()}T12:00:00Z`);
  tag.setUTCDate(tag.getUTCDate() + n);
  return tag.toISOString().slice(0, 10);
};
const status = (facts: Partial<VatStatusFacts>) =>
  renderToStaticMarkup(createElement(VatStatus, { current: null, filedOn: null, dueDate: inTagen(-18), pflichtig: true, ...facts }));

describe("Status einer Voranmeldung ohne gespeicherte Anmeldung (#2103)", () => {
  it("nach der Frist „Überfällig“ mit den Tagen seit der Frist, wie auf der Seite Fristen", () => {
    const html = status({});
    expect(html).toContain(">Überfällig<");
    expect(html).toContain("seit 18 Tagen");
    expect(html).toContain("status-warn status-urgent");
    expect(html).not.toContain("Noch nicht angelegt");
  });

  it("am Tag der Frist und davor „Noch nicht angelegt“", () => {
    expect(status({ dueDate: inTagen(0) })).toContain("Noch nicht angelegt");
    expect(status({ dueDate: inTagen(5) })).toContain("Noch nicht angelegt");
  });

  it("ein Zeitraum, der nicht zählt (vor dem ersten Buchungsmonat, Kleinunternehmer, befreit), wird nicht überfällig", () => {
    const html = status({ pflichtig: false });
    expect(html).toContain("Noch nicht angelegt");
    expect(html).not.toContain("Überfällig");
  });

  it("ein gespeicherter Entwurf nach der Frist heißt ebenso „Überfällig“, mit „Entwurf · seit …“ und dem Ring (Thomas, #2103)", () => {
    const html = status({ current: { status: "draft", sentAt: null, berichtigt: false } });
    expect(html).toContain(">Überfällig<");
    expect(html).toContain("Entwurf · seit 18 Tagen");
    expect(html).toContain("status-warn status-urgent status-draft");
  });

  it("ein Entwurf am Tag der Frist bleibt „Entwurf“ mit dem Tag der Frist", () => {
    const html = status({ current: { status: "draft", sentAt: null, berichtigt: false }, dueDate: inTagen(0) });
    expect(html).toContain(">Entwurf<");
    expect(html).toContain(`fällig ${formatDayMonth(inTagen(0))}`);
  });

  it("eine offene Berichtigung nach der Frist ist nicht überfällig: Der Zeitraum ist fristgerecht abgegeben", () => {
    const html = status({ current: { status: "draft", sentAt: null, berichtigt: true } });
    expect(html).toContain(">Entwurf<");
    expect(html).not.toContain("Überfällig");
  });
});
