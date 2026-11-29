import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { databaseUrlFuer } from "./durchlaeufe.ts";
import { einrichten, gehe } from "./einrichtung.ts";

test("Externe Lohnmonate erscheinen als Hinweis und lassen den Jahresabschluss zu", async ({ page }) => {
  await einrichten(page);
  const firma = page.getByRole("form", { name: "Firmendaten" });
  await firma.getByLabel("Rechtsform").selectOption("gmbh");
  await firma.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Firmendaten gespeichert.")).toBeVisible();
  const sql = postgres(databaseUrlFuer("abschlusskontrollen"), { max: 1 });
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('haben.actor', 'e2e-abschluss', true)`;
      await tx`insert into employees (personalnummer, vorname, nachname, geburtsdatum, steuer_id, steuerklasse, art, monatsgehalt,
        krankenversicherung, statusfeststellung, eintritt, austritt)
        values (1, 'Max', 'Beispiel', '1985-03-27', '86095742719', 1, 'ggf', 10000, 'privat', 'versicherungsfrei', '2025-12-01', '2025-12-31')`;
    });
  } finally {
    await sql.end();
  }
  await gehe(page, "/abschluss/2025");
  await expect(page.getByRole("region", { name: "Offene Punkte" })).toContainText(
    "Max Beispiel: Lohn 2025 für Monat 12 gilt als extern; die externe Abrechnung ist hier nicht geprüft.",
  );
  await expect(page.getByRole("button", { name: "2025 abschließen", exact: true })).toBeEnabled();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "2025 abschließen", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Jahr 2025 endgültig abschließen?" });
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "2025 abschließen", exact: true }).click();
  await expect(page.getByText("Das Jahr 2025 ist abgeschlossen.", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Jahr abschließen" })).toContainText("Die Buchungen sind seitdem unverändert.");
});
