import { expect, test } from "@playwright/test";
import { databaseUrlFuer, portFuer } from "./durchlaeufe.ts";
import { einrichten, gehe } from "./einrichtung.ts";

/**
 * Umsätze von Hand (#1867): Auf einem Bankkonto ohne Abruf einen Umsatz eintragen, die Fundstelle nachtragen und ihn
 * stornieren. Vor dem letzten importierten Tag lehnt Haben den Eintrag ab: Ein Konto bekommt Umsätze aus einer Quelle.
 */

const DURCHLAUF = "bank-von-hand";

/** Ein importierter Umsatz vom 02.10.2026; von Hand geht es danach weiter */
async function kontoAnlegen(): Promise<string> {
  const url = databaseUrlFuer(DURCHLAUF);
  if (!new URL(url).pathname.endsWith("bank_von_hand_e2e")) throw new Error("Eigene E2E-Datenbank fehlt.");
  Object.assign(process.env, {
    DATABASE_URL: url,
    BETTER_AUTH_URL: `http://localhost:${portFuer(DURCHLAUF)}`,
    BETTER_AUTH_SECRET: "e2e-geheimnis-mindestens-zweiunddreissig-zeichen",
    HABEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  });
  const { closeDatabase } = await import("../src/server/db/index.ts");
  try {
    const bank = await import("../src/server/modules/bank/index.ts");
    const kopf = `"Girokonto";"DE12 1203 0000 1234 5678 90"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
    const zeile = ["02.10.26", "02.10.26", "Gebucht", "Erika Beispiel", "Mustermann IT", "Rechnung 2026-041", "Eingang", "", "238,00", "", "", ""];
    const bytes = new TextEncoder().encode(`﻿${kopf}${zeile.map((c) => `"${c}"`).join(";")}\n`);
    const { accountId } = await bank.importStatement("system:bank-von-hand-e2e", { bytes, filename: "auszug-oktober.csv" }, null);
    return accountId;
  } finally {
    await closeDatabase();
  }
}

test("Umsatz von Hand eintragen, Fundstelle nachtragen und stornieren", async ({ page }) => {
  await einrichten(page);
  const kontoId = await kontoAnlegen();
  await gehe(page, `/bank?konto=${kontoId}`);
  const umsaetze = page.getByRole("region", { name: "Umsätze", exact: true });
  const dialog = page.getByRole("dialog", { name: /Umsatz eintragen/ });
  const formular = (datum: string) => async () => {
    await dialog.getByLabel("Buchungstag").fill(datum);
    await dialog.getByLabel("Betrag in €").fill("49,90");
    await dialog.getByLabel("Gegenpartei", { exact: true }).fill("Büromarkt Nord");
    await dialog.getByLabel("Verwendungszweck").fill("Druckerpapier");
    await dialog.getByRole("button", { name: "Eintragen" }).click();
  };

  // Auch im Menü der Karte
  await page
    .getByRole("button", { name: /^Aktionen für / })
    .first()
    .click();
  await expect(page.getByRole("menuitem", { name: "Umsatz eintragen …" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Am oder vor dem letzten importierten Tag nicht
  await umsaetze.getByRole("button", { name: "Umsatz eintragen" }).click();
  await formular("2026-10-02")();
  await expect(dialog.getByRole("alert")).toContainText(/Für .+ sind Umsätze bis 02\.10\.2026 importiert\./);

  await formular("2026-10-05")();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/[?&]umsatz=[0-9a-f-]{36}/);
  const zuordnung = page.getByRole("complementary", { name: "Zuordnung" });
  await expect(zuordnung).toContainText("Büromarkt Nord");
  await expect(zuordnung).toContainText("Von Hand eingetragen am");
  await expect(zuordnung).toContainText("Fundstelle: noch nicht eingetragen");
  const zeile = umsaetze.locator(".tx-row", { hasText: "Büromarkt Nord" });
  await expect(zeile).toContainText("−49,90 €");
  await expect(zeile).toContainText("von Hand · Druckerpapier");

  await zuordnung.getByRole("button", { name: "Fundstelle ändern" }).click();
  await zuordnung.getByLabel("Fundstelle auf dem Kontoauszug").fill("Auszug 10/2026, Position 3");
  await zuordnung.getByRole("button", { name: "Fundstelle speichern" }).click();
  await expect(zuordnung).toContainText("Fundstelle: Auszug 10/2026, Position 3");

  await zuordnung.getByRole("button", { name: "Stornieren" }).click();
  const rueckfrage = page.getByRole("dialog", { name: "Umsatz stornieren?" });
  await expect(rueckfrage).toContainText("05.10.2026");
  await expect(rueckfrage).toContainText("Büromarkt Nord");
  await rueckfrage.getByRole("button", { name: "Stornieren" }).click();
  await expect(zuordnung).toContainText("Von Hand eingetragen, storniert");
  await expect(zuordnung.getByRole("button", { name: "Stornieren" })).toHaveCount(0);
  // Das Storno bleibt: keine Aufhebung der Verrechnung
  await expect(zuordnung).toContainText("Verrechnet");
  await expect(zuordnung.getByRole("button", { name: "Aufheben" })).toHaveCount(0);

  await gehe(page, `/bank?konto=${kontoId}&filter=alle`);
  const gegenzeile = umsaetze.locator(".tx-row", { hasText: "Storno: Druckerpapier" });
  await expect(gegenzeile).toContainText("+49,90 €");
  await gegenzeile.click();
  await expect(zuordnung).toContainText("Storno, von Hand");
  await expect(zuordnung.getByRole("button", { name: "Fundstelle ändern" })).toHaveCount(0);
});
