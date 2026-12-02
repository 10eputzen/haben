import { expect, type Page, test } from "@playwright/test";
import postgres from "postgres";
import { CUSTOMERS, bestaetigen, durchlaufSeite, einrichten, gehe, INVOICES, kontaktAnlegen, kundeWaehlen, rechnungFestschreiben } from "./einrichtung.ts";

import { abzugSichern } from "./abzug.ts";
import { databaseUrlFuer } from "./durchlaeufe.ts";

/**
 * Rechnungen, Angebote und Kasse in eigener, leerer Datenbank (Projekt „rechnungen“, e2e/durchlaeufe.ts), parallel zu
 * app.spec.ts. Der Abzug nach der Einrichtung, den drei Kunden und der ersten festgeschriebenen Rechnung ist der Anfang
 * der Abschnitte rechnungen-*.spec.ts (ABZUG_AUS in e2e/durchlaeufe.ts). Weitere Buchungen kommen erst nach dem Abzug.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
let pageErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  ({ page, pageErrors } = await durchlaufSeite(browser));
});

test.afterAll(async () => {
  await page.context().close();
});

const _go = (path: string) => gehe(page, path);

test("Einrichtung mit drei Kunden und einer festgeschriebenen Rechnung", async () => {
  await einrichten(page);
  for (const kunde of CUSTOMERS) await kontaktAnlegen(page, kunde);
  // „Rechnung per E-Mail“ verschickt die erste festgeschriebene Rechnung der Liste
  await rechnungFestschreiben(page, INVOICES[0]!);
});

test("Keine Fehler im Browser", async () => {
  expect(pageErrors).toEqual([]);
});

test("Abzug für die Abschnitte sichern", async () => {
  await abzugSichern("rechnungen", page.context());
});

test("KOST1 und KOST2 aus den Einstellungen gelangen über den Rechnungseditor ins Journal (#313)", async () => {
  await gehe(page, "/einstellungen?bereich=konten");
  const form = page.getByRole("form", { name: "Neue Kostenstelle" });
  for (const [dimension, code, name] of [
    ["KOST1", "PROJEKT", "Projekt"],
    ["KOST2", "001", "Standort"],
  ] as const) {
    await form.getByLabel("DATEV-Feld").selectOption({ label: dimension });
    await form.getByLabel("Kennung").fill(code);
    await form.getByLabel("Name", { exact: true }).fill(name);
    await form.getByRole("button", { name: "Kostenstelle anlegen" }).click();
    await expect(page.getByRole("group", { name: "Kostenstellen der Firma" }).getByText(`${dimension} · ${code}`, { exact: true })).toBeVisible();
  }

  await gehe(page, "/rechnungen/neu");
  await kundeWaehlen(page, INVOICES[0]!.customer);
  await page.getByLabel("Beschreibung Position 1", { exact: true }).fill("Projektleistung");
  await page.getByLabel(/Einzelpreis Position 1/).fill("100,00");
  await page.getByLabel("KOST1 · Position 1").selectOption({ label: "PROJEKT · Projekt" });
  await page.getByLabel("KOST2 · Position 1").selectOption({ label: "001 · Standort" });
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await page.waitForURL(/rechnungen\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  await gehe(page, `/rechnungen/${id}`);
  await expect(page.getByLabel("KOST1 · Position 1").locator("option:checked")).toHaveText("PROJEKT · Projekt");
  await expect(page.getByLabel("KOST2 · Position 1").locator("option:checked")).toHaveText("001 · Standort");
  await page.getByRole("button", { name: "Festschreiben", exact: true }).click();
  await bestaetigen(page, "Festschreiben");
  await expect(page.getByText(/Festgeschrieben/).first()).toBeVisible({ timeout: 30_000 });

  const sql = postgres(databaseUrlFuer("rechnungen"), { max: 1 });
  let datum = "";
  try {
    const zeilen = await sql`select l.kost1, l.kost2, l.credit, e.date::text from journal_lines l join journal_entries e on e.id = l.entry_id
      where e.source_type = 'invoice' and e.source_id = ${id} and l.kost1 is not null`;
    expect(zeilen).toEqual([{ kost1: "PROJEKT", kost2: "001", credit: 10_000, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);
    datum = zeilen[0]!.date;
  } finally {
    await sql.end();
  }
  const jahr = datum.slice(0, 4);
  const monat = String(Number(datum.slice(5, 7)));
  await gehe(page, `/auswertungen?kostenstellen=ja&jahr=${jahr}&monat=${monat}&kost=PROJEKT`);
  const summen = page.getByRole("region", { name: "Gebuchte Erlöse und Aufwendungen" });
  await expect(summen.getByRole("row", { name: /PROJEKT · Projekt/ })).toContainText(/100,00/);
  await expect(page.getByRole("heading", { name: "Buchungen · Projekt" })).toBeVisible();
  const kostenstellenfeld = page.getByLabel("Kostenstellenfeld");
  await expect(kostenstellenfeld).toHaveValue("kost1");
  await kostenstellenfeld.selectOption("kost2");
  await expect(page).toHaveURL((url) => url.searchParams.get("jahr") === jahr && url.searchParams.get("monat") === monat && !url.searchParams.has("kost"));
  await expect(summen.getByRole("row", { name: /001 · Standort/ })).toContainText(/100,00/);
  await summen.getByRole("link", { name: "001 · Standort" }).click();
  const buchungen = page.getByRole("region", { name: "Buchungen · Standort" });
  const journal = buchungen.getByRole("link", { name: /Rechnung/ });
  await expect(journal).toBeVisible();
  await expect(buchungen.getByRole("row", { name: /Rechnung/ })).toContainText(/100,00/);
  await journal.click();
  await expect(page).toHaveURL((url) => url.pathname === "/buchungen" && url.hash.startsWith("#buchung-"));
  await page.goBack();
  await expect(kostenstellenfeld).toHaveValue("kost2");
  await expect(buchungen).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("Wiederkehrende Rechnung: KOST1 und KOST2 speichern und archivierte Zuordnung entfernen (#313)", async () => {
  await gehe(page, "/einstellungen?bereich=konten");
  const form = page.getByRole("form", { name: "Neue Kostenstelle" });
  for (const [dimension, code, name] of [
    ["KOST1", "SERIE", "Wartungsverträge"],
    ["KOST2", "WERK", "Werkstatt"],
  ] as const) {
    await form.getByLabel("DATEV-Feld").selectOption({ label: dimension });
    await form.getByLabel("Kennung").fill(code);
    await form.getByLabel("Name", { exact: true }).fill(name);
    await form.getByRole("button", { name: "Kostenstelle anlegen" }).click();
    await expect(page.getByRole("group", { name: "Kostenstellen der Firma" }).getByText(`${dimension} · ${code}`, { exact: true })).toBeVisible();
  }

  await gehe(page, "/rechnungen/wiederkehrend/neu");
  await page.getByLabel("Bezeichnung", { exact: true }).fill("Monatliche Wartung");
  await kundeWaehlen(page, INVOICES[0]!.customer);
  await page.getByLabel("Beschreibung Position 1", { exact: true }).fill("Wartung");
  await page.getByLabel(/Einzelpreis Position 1/).fill("100,00");
  const kost1 = page.getByLabel("KOST1 · Position 1");
  const kost2 = page.getByLabel("KOST2 · Position 1");
  await kost1.selectOption({ label: "SERIE · Wartungsverträge" });
  await kost2.selectOption({ label: "WERK · Werkstatt" });
  await page.getByRole("button", { name: "Vorlage anlegen" }).click();
  await page.waitForURL(/\/rechnungen\/wiederkehrend\/[0-9a-f-]{36}$/);
  const vorlage = new URL(page.url()).pathname;
  await gehe(page, vorlage);
  await expect(kost1.locator("option:checked")).toHaveText("SERIE · Wartungsverträge");
  await expect(kost2.locator("option:checked")).toHaveText("WERK · Werkstatt");

  await gehe(page, "/einstellungen?bereich=konten");
  await page.getByRole("button", { name: "Kostenstelle KOST1 SERIE archivieren" }).click();
  await expect(page.getByText("Kostenstelle „SERIE“ archiviert.")).toBeVisible();
  await gehe(page, vorlage);
  await expect(kost1.locator("option:checked")).toHaveText("SERIE · Wartungsverträge (archiviert)");
  await expect(kost1.locator("option:checked")).toBeDisabled();
  await kost1.selectOption("");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("Gespeichert.", { exact: true })).toBeVisible();
  await gehe(page, vorlage);
  await expect(kost1.getByRole("option", { name: /SERIE/ })).toHaveCount(0);
  await expect(kost2.locator("option:checked")).toHaveText("WERK · Werkstatt");
});
