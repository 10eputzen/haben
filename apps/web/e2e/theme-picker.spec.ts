import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { THEMES } from "../src/lib/theme.ts";
import { SESSION } from "./daten.ts";
import { abgearbeitet } from "./warten.ts";

/**
 * Farbschema unten in der Navigation (components/ThemePicker.tsx): ein Feld „Darstellung“, dessen Liste zwei Spalten hat,
 * links die Farbe, rechts der Modus. Standard ohne gespeicherte Wahl ist „System“. Maus, Tastatur, Probe beim Überfahren,
 * Esc, axe in hell und dunkel, Desktop und Handy, alle vier Farben. Jeder Test beginnt ohne gespeicherte Wahl (eigener
 * Browserkontext).
 */

test.use({ storageState: SESSION, viewport: { width: 1280, height: 800 } });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** axe nur über Feld und Liste: Die übrige Seite prüft barrierefreiheit.spec.ts */
async function noViolations(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).include(".nav-theme").withTags(WCAG).analyze();
  expect(
    violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${v.help} → ${n.target.join(" ")}`)),
    where,
  ).toEqual([]);
}

/** Das sichtbare Feld; die eingeklappte Leiste hat ein zweites im DOM */
const field = (page: Page) => page.getByRole("combobox", { name: "Darstellung" }).filter({ visible: true });

/** Die beiden Listen über `aria-controls` des Felds: erst Farbe, dann Modus */
async function columns(button: Locator): Promise<[Locator, Locator]> {
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const [colorId, modeId] = (await button.getAttribute("aria-controls"))!.split(" ");
  const page = button.page();
  return [page.locator(`[id="${colorId}"]`), page.locator(`[id="${modeId}"]`)];
}

/** Der übernommene Eintrag einer Spalte (Haken, fett); aria-selected trägt nach APG der aktive */
const selectedIn = (column: Locator) => column.locator(".combobox-option.selected");

const stored = (page: Page) => page.evaluate(() => [localStorage.getItem("haben-theme"), localStorage.getItem("haben-modus")]);

async function openPicker(page: Page) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page
    .locator(".nav-body")
    .filter({ visible: true })
    .evaluate((el) => el.scrollTo(0, el.scrollHeight));
  return field(page);
}

test("ohne gespeicherte Wahl gilt „System“ und folgt dem Gerät; ein gespeicherter Modus bleibt", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const button = await openPicker(page);
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "wald");
  await expect(html).toHaveAttribute("data-mode", "dark");
  await expect(button).toHaveText("Wald · System");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-mode", "light");
  expect(await stored(page)).toEqual([null, null]);

  // Wer „Hell“ gespeichert hat, behält es, auch wenn das Gerät dunkel ist
  await page.evaluate(() => localStorage.setItem("haben-modus", "hell"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload({ waitUntil: "networkidle" });
  await expect(html).toHaveAttribute("data-mode", "light");
  await expect(field(page)).toHaveText("Wald · Hell");
});

test("Maus: zwei Spalten mit Haken, Probe beim Überfahren, bleibt nach der Wahl offen, Esc stellt zurück", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  const html = page.locator("html");
  await button.click();
  const [colorColumn, modeColumn] = await columns(button);
  await expect(colorColumn).toHaveAccessibleName("Farbe");
  await expect(modeColumn).toHaveAccessibleName("Modus");
  await expect(colorColumn.getByRole("option")).toHaveText(["Wald", "Ozean", "Pflaume", "Graphit"]);
  // „System“ zuerst; der Satz darunter ist Beschreibung, nicht Name
  await expect(modeColumn.getByRole("option")).toHaveText(["System", "Hell", "Dunkel"]);
  await expect(modeColumn.getByRole("option", { name: "System", exact: true })).toHaveAccessibleDescription("Gerät gerade hell");
  await expect(selectedIn(colorColumn)).toContainText("Wald");
  await expect(selectedIn(modeColumn)).toContainText("System");
  // Die Liste steht rechts neben der Navigation, ganz im Bild
  const list = page.locator(".theme-picker-list");
  const box = (await list.boundingBox())!;
  const nav = (await page.locator("nav.nav, .nav").first().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(nav.x + nav.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await noViolations(page, "offen, hell");

  // Probe: Überfahren zeigt die Farbe, speichert aber nichts
  await colorColumn.getByRole("option", { name: "Ozean" }).hover();
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await modeColumn.getByRole("option", { name: "Dunkel" }).hover();
  await expect(html).toHaveAttribute("data-theme", "wald");
  await expect(html).toHaveAttribute("data-mode", "dark");
  expect(await stored(page)).toEqual([null, null]);

  // Wahl per Klick: gespeichert, die Liste bleibt offen, der Haken wandert
  await colorColumn.getByRole("option", { name: "Pflaume" }).click();
  await expect(html).toHaveAttribute("data-theme", "pflaume");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(selectedIn(colorColumn)).toContainText("Pflaume");
  await modeColumn.getByRole("option", { name: "Dunkel" }).click();
  await expect(html).toHaveAttribute("data-mode", "dark");
  expect(await stored(page)).toEqual(["pflaume", "dunkel"]);
  await expect(button).toHaveText("Pflaume · Dunkel");
  await noViolations(page, "offen, dunkel");

  // Esc nach einer Probe: zu, und wieder die gespeicherte Wahl
  await modeColumn.getByRole("option", { name: "Hell" }).hover();
  await expect(html).toHaveAttribute("data-mode", "light");
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toBeFocused();
  await expect(html).toHaveAttribute("data-mode", "dark");
  await expect(html).toHaveAttribute("data-theme", "pflaume");

  // Klick daneben schließt
  await button.click();
  await page.locator("main").click({ position: { x: 600, y: 40 } });
  await expect(button).toHaveAttribute("aria-expanded", "false");

  // Nach dem Neuladen gilt die Wahl
  await page.reload({ waitUntil: "networkidle" });
  await expect(html).toHaveAttribute("data-theme", "pflaume");
  await expect(html).toHaveAttribute("data-mode", "dark");
  await expect(field(page)).toHaveText("Pflaume · Dunkel");
});

test("Tastatur: hoch und runter in der Spalte, links und rechts wechseln sie, Enter wählt, Esc stellt zurück", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  const html = page.locator("html");
  const activeText = () => button.evaluate((el) => document.getElementById(el.getAttribute("aria-activedescendant") ?? "")?.textContent);
  await button.focus();
  await button.press("Enter");
  const [colorColumn, modeColumn] = await columns(button);
  expect(await activeText()).toBe("Wald");
  await button.press("ArrowDown");
  expect(await activeText()).toBe("Ozean");
  await expect(html).toHaveAttribute("data-theme", "ozean");

  // Rechts: in den Modus auf den gewählten, die Probe der Farbe endet
  await button.press("ArrowRight");
  await expect(button).toHaveAttribute("aria-activedescendant", (await modeColumn.getByRole("option", { name: "System", exact: true }).getAttribute("id"))!);
  await expect(html).toHaveAttribute("data-theme", "wald");
  await button.press("ArrowDown");
  await button.press("ArrowDown");
  expect(await activeText()).toBe("Dunkel");
  await expect(html).toHaveAttribute("data-mode", "dark");
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  expect(await stored(page)).toEqual(["wald", "dunkel"]);
  await expect(selectedIn(modeColumn)).toContainText("Dunkel");

  // Links zurück; ein Buchstabe springt, auch über die Spalten
  await button.press("ArrowLeft");
  expect(await activeText()).toBe("Wald");
  await button.press("g");
  expect(await activeText()).toBe("Graphit");
  await expect(html).toHaveAttribute("data-theme", "graphit");
  await button.press("Escape");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(html).toHaveAttribute("data-theme", "wald");
  await expect(html).toHaveAttribute("data-mode", "dark");

  // Leertaste öffnet, Tab übernimmt die aktive Zeile und schließt
  await button.press(" ");
  expect(await activeText()).toBe("Wald");
  await button.press("End");
  expect(await activeText()).toBe("Graphit");
  await button.press("Tab");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  expect(await stored(page)).toEqual(["graphit", "dunkel"]);
  await expect(colorColumn).toHaveCount(0);
});

for (const modeLabel of ["Hell", "Dunkel"] as const) {
  test(`alle vier Farben, ${modeLabel}: Feld und offene Liste ohne Verstöße`, async ({ page }) => {
    const button = await openPicker(page);
    await button.click();
    const [colorList, modeList] = await columns(button);
    await modeList.getByRole("option", { name: modeLabel }).click();
    for (const { id, label } of THEMES) {
      await colorList.getByRole("option", { name: label }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", id);
      await expect(button).toHaveText(`${label} · ${modeLabel}`);
      await noViolations(page, `${label} ${modeLabel}`);
    }
  });
}

test("Handy: Liste in voller Breite unter dem Feld, Wahl per Tippen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Menü" }).click();
  const button = field(page);
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const [colorColumn, modeColumn] = await columns(button);
  const list = page.locator(".theme-picker-list");
  await expect(list).toBeInViewport();
  const [b, listBox] = [(await button.boundingBox())!, (await list.boundingBox())!];
  expect(Math.abs(listBox.width - b.width)).toBeLessThanOrEqual(1);
  expect(listBox.y).toBeGreaterThan(b.y + b.height);
  // Tippflächen mindestens 44px
  expect(b.height).toBeGreaterThanOrEqual(44);
  await noViolations(page, "Handy hell");
  await colorColumn.getByRole("option", { name: "Ozean" }).click();
  await modeColumn.getByRole("option", { name: "Dunkel" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "ozean");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await noViolations(page, "Handy dunkel");
});

test("Maus: Streifen probt nicht sofort, Verlassen der Liste beendet die Probe", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  const html = page.locator("html");
  await button.click();
  const [colorColumn] = await columns(button);
  await colorColumn.getByRole("option", { name: "Ozean" }).hover();
  // Erst nach kurzem Verweilen (150ms) färbt die Probe um
  expect(await html.getAttribute("data-theme")).toBe("wald");
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await page.mouse.move(1000, 100);
  await expect(html).toHaveAttribute("data-theme", "wald");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  expect(await stored(page)).toEqual([null, null]);
});

test("eingeklappte Leiste: Liste im Menü „Konto & Darstellung“, Pfeile und Esc bleiben bei der Liste", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/", { waitUntil: "networkidle" });
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await nav.getByRole("button", { name: "Seitenleiste einklappen" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-nav", "collapsed");
  const account = nav.getByRole("button", { name: /Konto & Darstellung/ });
  await account.click();
  await expect(account).toHaveAttribute("aria-expanded", "true");
  const button = field(page);
  await button.focus();
  await button.press("Enter");
  const [, modeColumn] = await columns(button);
  // Neben dem Menü und ganz im Bild
  const [menu, list] = [
    (await page.locator(".nav-flyout").filter({ visible: true }).boundingBox())!,
    (await page.locator(".theme-picker-list").boundingBox())!,
  ];
  expect(list.x).toBeGreaterThanOrEqual(menu.x + menu.width);
  expect(list.y).toBeGreaterThanOrEqual(0);
  expect(list.y + list.height).toBeLessThanOrEqual(800);
  // Pfeile bewegen in der Liste, statt im Menü weiterzuspringen oder es zu schließen
  await button.press("ArrowDown");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "ozean");
  await button.press("ArrowRight");
  await button.press("ArrowLeft");
  await expect(button).toBeFocused();
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await button.press("ArrowRight");
  await button.press("ArrowDown");
  await button.press("Enter");
  await expect(selectedIn(modeColumn)).toContainText("Hell");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  // Esc schließt erst die Liste, dann das Menü
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await expect(button).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await noViolations(page, "eingeklappt");
});

for (const modeKey of ["hell", "dunkel"] as const) {
  test(`Desktop: Unterkante der offenen Liste liegt auf der Unterkante des Felds (${modeKey})`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("haben-modus", m), modeKey);
    const button = await openPicker(page);
    await button.click();
    await columns(button);
    const list = (await page.locator(".theme-picker-list").boundingBox())!;
    const field = (await button.boundingBox())!;
    expect(Math.abs(list.y + list.height - (field.y + field.height)), "Rahmen von Feld und Liste").toBeLessThanOrEqual(1);
    // Sichtbar endet das offene Feld am Ring um den Knopf (outline), nicht an seinem Rahmen
    const visible = await button.evaluate((el) => {
      const styles = getComputedStyle(el);
      const ring = styles.outlineStyle === "none" ? 0 : Number.parseFloat(styles.outlineWidth) + Number.parseFloat(styles.outlineOffset);
      return el.getBoundingClientRect().bottom + Math.max(0, ring);
    });
    expect(Math.abs(list.y + list.height - visible), "sichtbare Unterkante mit Ring").toBeLessThanOrEqual(1);
  });
}

// Befund Codex: In einem niedrigen Fenster rollt die Liste; Ende traf Graphit, ohne die Zeile ins Bild zu holen
test("niedriges Fenster: Pfeiltasten holen die aktive Zeile ganz ins Bild", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 210 });
  const button = await openPicker(page);
  await button.focus();
  await button.press("Enter");
  const [colorColumn] = await columns(button);
  await button.press("End");
  await expect(colorColumn.getByRole("option", { name: "Graphit" })).toBeInViewport({ ratio: 1 });
  await expect(button).toBeFocused();
});

// Safari meldet ein mousemove ohne Bewegung, wenn die Liste unter dem ruhenden Zeiger rollt: Das zählt nicht als Maus
test("mousemove ohne Bewegung: aktive Zeile, Probe und Fokusring der Tastatur bleiben", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  const html = page.locator("html");
  await button.focus();
  await button.press("Enter");
  const [colorColumn] = await columns(button);
  await button.press("ArrowDown");
  await expect(html).toHaveAttribute("data-theme", "ozean");
  const oceanId = (await colorColumn.getByRole("option", { name: "Ozean" }).getAttribute("id"))!;
  await expect(button).toHaveAttribute("aria-activedescendant", oceanId);
  await expect(page.locator(".theme-picker-list")).toHaveClass(/option-list-keyboard/);
  await colorColumn.getByRole("option", { name: "Pflaume" }).dispatchEvent("mousemove", { bubbles: true, movementX: 0, movementY: 0 });
  await abgearbeitet(page);
  await expect(button).toHaveAttribute("aria-activedescendant", oceanId);
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await expect(page.locator(".theme-picker-list")).toHaveClass(/option-list-keyboard/);
});

// Befund Codex: Ruhte die Maus über der Liste, während die Tastatur wählte, setzte ihr Verlassen die aktive Zeile zurück
test("Maus verlässt die Liste nach einer Wahl per Tastatur: die aktive Zeile bleibt", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  await button.click();
  const [colorColumn] = await columns(button);
  await colorColumn.getByRole("option", { name: "Wald" }).hover();
  await button.press("ArrowDown");
  const oceanId = (await colorColumn.getByRole("option", { name: "Ozean" }).getAttribute("id"))!;
  await expect(button).toHaveAttribute("aria-activedescendant", oceanId);
  await page.mouse.move(1000, 100);
  await abgearbeitet(page);
  await expect(button).toHaveAttribute("aria-activedescendant", oceanId);
  await button.press("Enter");
  expect(await stored(page)).toEqual(["ozean", "system"]);
});

// Befund Codex Runde 3: Eine Taste, die nichts ansteuert (Umschalt), galt als Tastatur; das Verlassen beendete die Probe nicht
test("Maus probt, Umschalt, Maus verlässt die Liste: die Probe endet", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const button = await openPicker(page);
  const html = page.locator("html");
  await button.click();
  const [colorColumn] = await columns(button);
  await colorColumn.getByRole("option", { name: "Ozean" }).hover();
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await button.press("Shift");
  await page.mouse.move(1000, 100);
  await expect(html).toHaveAttribute("data-theme", "wald");
});

// tdd-review und Codex Runde 3: Die Probe einer Spalte zeigt in der anderen den gespeicherten Wert, auch nach einem anderen Tab
test("anderer Tab speichert den Modus während der Probe einer Farbe: die Probe zeigt den neuen Modus", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const secondPage = await context.newPage();
  await secondPage.goto("/", { waitUntil: "networkidle" });
  const button = await openPicker(page);
  await page.bringToFront();
  const html = page.locator("html");
  await button.focus();
  await button.press("Enter");
  const [, modeColumn] = await columns(button);
  await button.press("ArrowDown");
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await expect(html).toHaveAttribute("data-mode", "light");
  await secondPage.evaluate(() => {
    localStorage.setItem("haben-theme", "wald");
    localStorage.setItem("haben-modus", "dunkel");
  });
  await expect(selectedIn(modeColumn)).toContainText("Dunkel");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(html).toHaveAttribute("data-theme", "ozean");
  await expect(html).toHaveAttribute("data-mode", "dark");
});
