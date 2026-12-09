import { expect, test } from "@playwright/test";
import { SESSION } from "./daten.ts";
import { gehe } from "./warten.ts";

/**
 * Datumsfelder sind `DatumFeld`, kein `<input type="date">`: Das hielt in Chrome unter Android rechts Platz für einen Pfeil
 * frei, den `appearance: none` ausblendete, und schnitt im schmalen Feld das Datum ab. Mit der Sitzung aus app.spec.ts
 * (Projekt „mit-daten“).
 */

test.use({ storageState: SESSION });

test("Datumsfeld ist so hoch wie sein Nachbar und zeigt das Datum deutsch", async ({ page }) => {
  await gehe(page, "/rechnungen/neu");
  const nachbar = await page.getByLabel("Zahlungsziel in Tagen").boundingBox();
  const feld = page.getByLabel("Rechnungsdatum");
  await feld.fill("3.11.2026");
  await feld.blur();
  await expect(feld).toHaveValue("03.11.2026");
  expect((await feld.boundingBox())?.height).toBe(nachbar?.height);
});

test("bei 320px steht das ganze Datum im Zeitraum, der Kalender wählt per Tastatur", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await gehe(page, "/belege?von=2026-11-03&bis=2026-12-24");
  await page.getByRole("button", { name: /bis/ }).click();
  const von = page.getByLabel("Von", { exact: true });
  await expect(von).toHaveValue("03.11.2026");
  // Der Text endet vor dem Knopf: nichts rollt im Feld, nichts liegt darunter
  const passt = await von.evaluate((el: HTMLInputElement) => {
    const knopf = el.parentElement?.querySelector("button")?.getBoundingClientRect();
    const stil = getComputedStyle(el);
    const textEnde = el.getBoundingClientRect().right - Number.parseFloat(stil.paddingRight);
    return el.scrollWidth <= el.clientWidth && knopf !== undefined && textEnde <= knopf.left;
  });
  expect(passt).toBe(true);

  await page.getByRole("button", { name: "Kalender öffnen" }).first().click();
  const blatt = page.getByRole("dialog", { name: "Von wählen" });
  await expect(blatt.getByRole("button", { name: "Dienstag, 3. November 2026" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(blatt).toBeHidden();
  await expect(von).toHaveValue("04.11.2026");
  await expect(von).toBeFocused();
});
