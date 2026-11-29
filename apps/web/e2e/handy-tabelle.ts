import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Am Handy (320 px, die Breite aus WCAG 1.4.10) prüfen, danach die alte Größe zurück: Serielle Tests teilen sich die Seite.
 * Scheitert die Prüfung, laufen die folgenden Tests der seriellen Datei ohnehin nicht mehr.
 */
export async function amHandy(page: Page, pruefen: () => Promise<void>) {
  const vorher = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 720 });
  await pruefen();
  if (vorher) await page.setViewportSize(vorher);
}

/**
 * Breite Tabelle per Tastatur (#2109, WCAG 2.1.1): Tab aus dem Element davor landet auf dem scrollenden Rahmen (ScrollBox),
 * nicht auf der Tabelle darin, und die Pfeiltaste nach rechts scrollt, bis der Kopf der Spalte ganz zu sehen ist.
 */
export async function perTastaturBisSpalte(page: Page, davor: Locator, rahmen: Locator, spalte: string) {
  const kopf = rahmen.getByRole("columnheader", { name: spalte });
  const sichtbar = () => kopf.evaluate((th) => th.getBoundingClientRect().right <= th.closest(".table-scroll")!.getBoundingClientRect().right + 1);
  expect(await sichtbar(), `„${spalte}“ ist anfangs verdeckt`).toBe(false);
  await davor.focus();
  await page.keyboard.press("Tab");
  await expect(rahmen).toBeFocused();
  // Jeder Druck scrollt 40px, sanft: alle 100 ms erneut drücken, bis der Kopf da ist
  await expect
    .poll(
      async () => {
        await page.keyboard.press("ArrowRight");
        return sichtbar();
      },
      { intervals: [100], timeout: 10_000 },
    )
    .toBe(true);
}
