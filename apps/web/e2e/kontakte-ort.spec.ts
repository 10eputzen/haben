import { expect, test, type Page } from "@playwright/test";
import { USER } from "./daten.ts";
import { einrichten, gehe, kontrasteInThemes, landWaehlen, ohneAxeVerstoesse, trefferliste, warteAufHydrierung } from "./einrichtung.ts";

/**
 * Ort zur deutschen PLZ vorgeschlagen (#2393): Im Kontaktformular nennt das Ortsfeld die Orte zur PLZ, gewählt wird per
 * Klick oder Tastatur, ein getippter Ort bleibt stehen, andere Länder bleiben wie zuvor. Ohne Aufruf nach außen: Jede
 * Anfrage, die nicht an den eigenen Server geht, blockiert und zählt der Test, und er verlangt, dass keine abläuft.
 */

// Ein Konto für alle drei Tests: Der erste richtet es ein, die übrigen melden sich an
test.describe.configure({ mode: "serial" });

/** Alle Anfragen an fremde Hosts blockieren und zählen; der Test verlangt am Ende, dass keine abgelaufen ist */
async function fremdeAnfragenZaehlen(page: Page): Promise<string[]> {
  const fremde: string[] = [];
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    fremde.push(route.request().url());
    return route.abort();
  });
  return fremde;
}

/** Mit dem Zugang aus der Einrichtung anmelden, für die Tests nach dem ersten */
async function anmelden(page: Page): Promise<void> {
  await gehe(page, "/login");
  await page.getByRole("button", { name: "Passwort verwenden" }).click();
  await page.getByLabel("E-Mail").fill(USER.email);
  await page.getByLabel("Passwort").fill(USER.password);
  await page.getByRole("button", { name: "Mit Passwort anmelden" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await warteAufHydrierung(page);
}

test("Ort zur PLZ vorschlagen, wählen und speichern, ohne nach außen zu fragen", async ({ page }) => {
  await einrichten(page);
  const fremde = await fremdeAnfragenZaehlen(page);
  await gehe(page, "/kontakte/neu");
  await expect(page.getByLabel("Name oder Firma")).toBeVisible();

  const plz = page.getByLabel("PLZ", { exact: true });
  const ort = page.getByRole("combobox", { name: "Ort", exact: true });
  await plz.fill("01945");
  await ort.click();
  const liste = trefferliste(page);
  // Mehrere Orte zu einer PLZ, hier aus GeoNames
  await expect(liste.getByRole("option", { name: "Grünewald" })).toBeVisible();
  await expect(liste.getByRole("option", { name: "Guteborn" })).toBeVisible();

  // Suchen und wählen
  await ort.fill("Guteborn");
  await liste.getByRole("option", { name: "Guteborn" }).click();
  await expect(ort).toHaveValue("Guteborn");

  await page.getByLabel("Name oder Firma").fill("Testwerk GmbH");
  await page.getByLabel("Straße und Hausnummer").fill("Waldweg 3");
  await page.getByRole("button", { name: "Kontakt anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Versionen" })).toBeVisible();
  await expect(page.getByLabel("Ort", { exact: true })).toHaveValue("Guteborn");
  // Kein Aufruf nach außen, auch nicht beim Vorschlagen und Wählen
  expect(fremde).toEqual([]);
});

test("Ort per Tastatur wählen, freier Text bleibt, andere Länder bleiben wie zuvor", async ({ page }) => {
  const fremde = await fremdeAnfragenZaehlen(page);
  await anmelden(page);
  await gehe(page, "/kontakte/neu");
  const ort = page.getByRole("combobox", { name: "Ort", exact: true });
  await page.getByLabel("PLZ", { exact: true }).fill("01945");

  // Pfeile und Enter: der zweite Ort der Liste
  await ort.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(ort).toHaveValue("Guteborn");

  // Ein getippter Ort, den die Liste nicht kennt, bleibt stehen
  await ort.fill("Klein Neudorf");
  await expect(ort).toHaveValue("Klein Neudorf");
  await page.keyboard.press("Escape");
  await expect(ort).toHaveValue("Klein Neudorf");

  // Ohne deutsches Land keine Vorschläge: das Feld ist ein gewöhnliches Eingabefeld, ohne Liste
  await landWaehlen(page, "CH");
  await expect(page.getByRole("combobox", { name: "Ort", exact: true })).toHaveCount(0);
  const feld = page.getByRole("textbox", { name: "Ort", exact: true });
  await expect(feld).toHaveValue("Klein Neudorf");
  await feld.fill("Zürich");
  await expect(feld).toHaveValue("Zürich");
  expect(fremde).toEqual([]);
});

test("Formular hell und dunkel, auf dem Handy ohne waagrechtes Scrollen", async ({ page }) => {
  await anmelden(page);
  await gehe(page, "/kontakte/neu");
  await ohneAxeVerstoesse(page, ["/kontakte/neu"]);
  await kontrasteInThemes(page, ["/kontakte/neu"]);
});
