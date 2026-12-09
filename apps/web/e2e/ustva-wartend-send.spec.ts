import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { TEST_PIN, testZertifikatsdatei } from "../src/test-fixtures/elster-zertifikat.ts";
import { YEAR } from "./daten.ts";
import { bestaetigen, einrichten, gehe, weitereAngabenOeffnen } from "./einrichtung.ts";
import { receiptJpeg } from "./belegbild.ts";
import { waehleKategorie } from "./kategorie.ts";
import { bezahlungWaehlen, nettoEintragen } from "./beleg-positionen.ts";

async function senden(page: Page) {
  const form = page.getByRole("form", { name: "An ELSTER übermitteln" });
  await form.getByLabel("Zertifikats-PIN").fill(TEST_PIN);
  await form.getByLabel("Nur Testübermittlung").uncheck();
  await form.getByRole("button", { name: "Prüfen und senden" }).click();
  await page.getByRole("dialog", { name: "Voranmeldung verbindlich senden?" }).getByRole("button", { name: "Verbindlich senden" }).click();
}

test("Wartender Beleg sperrt nur seinen UStVA-Zeitraum beim Senden", async ({ page, browser }) => {
  const sql = postgres(process.env.E2E_DATABASE_URL!, { max: 1 });
  try {
    await einrichten(page);
    await gehe(page, "/einstellungen?bereich=elster");
    const cert = page.getByRole("form", { name: "ELSTER-Zertifikat" });
    await cert
      .getByLabel("Zertifikatsdatei")
      .setInputFiles({ name: "test.pfx", mimeType: "application/x-pkcs12", buffer: Buffer.from(testZertifikatsdatei("rc2-40")) });
    await cert.getByLabel("Zertifikats-PIN (optional)").fill(TEST_PIN);
    await cert.getByRole("button", { name: "Hochladen" }).click();
    await expect(cert.getByRole("status")).toContainText("Zertifikat verschlüsselt gespeichert");
    await page.getByLabel("Ich habe die Datenschutzhinweise der Finanzverwaltung zur Kenntnis genommen.").check();
    await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
    await expect(page.getByText(/Bestätigt am/)).toBeVisible();

    await gehe(page, "/belege");
    await page
      .locator("input[type=file][multiple]")
      .setInputFiles([{ name: "kurs-wartend.jpg", mimeType: "image/jpeg", buffer: await receiptJpeg(browser, "Kurs Wartend GmbH") }]);
    await expect(page.getByText("kurs-wartend.jpg: abgelegt.")).toBeVisible();
    await page
      .getByRole("link", { name: /kurs-wartend\.jpg/ })
      .first()
      .click();
    await page.waitForURL(/belege\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;
    await page.getByLabel("Lieferant", { exact: true }).fill("Kurs Wartend GmbH");
    await page.getByLabel("Rechnungsnummer").fill("KURS-2653");
    await page.getByLabel("Belegdatum").fill(`${YEAR}-01-15`);
    await weitereAngabenOeffnen(page);
    await page.getByLabel("Währung", { exact: true }).fill("USD");
    await nettoEintragen(page, "108,00", 1, "USD");
    await waehleKategorie(page.getByLabel("Kategorie"), "telefon");
    await bezahlungWaehlen(page, "privat");
    await page.locator(".page-head").getByRole("button", { name: "Speichern" }).click();
    await page.waitForLoadState("networkidle");
    await page.locator(".page-head").getByRole("button", { name: "Buchen", exact: true }).click();
    await bestaetigen(page, "Buchen");
    await expect.poll(async () => (await sql`select status from documents where id = ${id}`)[0]?.status).toBe("wartend");

    await gehe(page, `/umsatzsteuer/${YEAR}-01`);
    await expect(page.getByText(/1 Beleg wartet auf den Umrechnungskurs/)).toBeVisible();
    await senden(page);
    await expect(page.getByRole("alert")).toContainText(`1 Beleg wartet auf den Umrechnungskurs (USD 01/${YEAR})`);
    const januar = await sql`select id, status from vat_returns where year = ${YEAR} and month = 1`;
    expect(januar).toHaveLength(1);
    expect(januar[0]!.status).not.toBe("sent");
    expect(await sql`select id from vat_return_submissions where vat_return_id = ${januar[0]!.id} and kind = 'send'`).toHaveLength(0);

    await gehe(page, `/umsatzsteuer/${YEAR}-02`);
    await expect(page.getByText(/1 Beleg wartet auf den Umrechnungskurs/)).toHaveCount(0);
    await senden(page);
    await expect.poll(async () => (await sql`select status from vat_returns where year = ${YEAR} and month = 2`)[0]?.status).toBe("sent");
    const februar =
      await sql`select s.kind, s.ok, s.transfer_ticket, s.response_xml, r.locked_at from vat_returns r join vat_return_submissions s on s.vat_return_id = r.id where r.year = ${YEAR} and r.month = 2 and s.kind = 'send'`;
    expect(februar).toHaveLength(1);
    expect(februar[0]).toMatchObject({ kind: "send", ok: true, transfer_ticket: "stub-ticket" });
    expect(februar[0]!.locked_at).toBeTruthy();
    expect(JSON.parse(februar[0]!.response_xml)).toMatchObject({ op: "send", datenartVersion: `UStVA_${YEAR}` });
    expect((await sql`select status from documents where id = ${id}`)[0]!.status).toBe("wartend");
    await expect(page.getByText("Voranmeldung übermittelt und festgeschrieben. Transfer-Ticket stub-ticket.")).toBeVisible();
  } finally {
    await sql.end();
  }
});
