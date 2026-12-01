import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Eine Auswahl (components/Select.tsx) bedienen wie `selectOption` ein `<select>`: Knopf klicken, Eintrag nach seiner
 * Bezeichnung wählen. Der Knopf zeigt danach die Bezeichnung; Beschreibung und Grund gehören nicht zum Namen des Eintrags.
 */
export async function pickOption(field: Locator, item: string): Promise<void> {
  await field.click();
  await (await optionList(field)).getByRole("option", { name: item, exact: true }).click();
  await expect(field).toHaveText(item);
  await expect(field).toHaveAttribute("aria-expanded", "false");
}

/** Dasselbe nur mit der Tastatur: öffnen, mit Pos1 zum ersten Eintrag, Pfeil runter bis zum gesuchten, Enter */
export async function pickOptionByKeyboard(field: Locator, item: string): Promise<void> {
  await field.focus();
  await field.press("Alt+ArrowDown");
  const names = await (await optionList(field))
    .getByRole("option")
    .evaluateAll((options) =>
      options.map((option) => document.getElementById(option.getAttribute("aria-labelledby") ?? "")?.textContent ?? option.textContent),
    );
  expect(names).toContain(item);
  await field.press("Home");
  for (let i = 0; i < names.indexOf(item); i++) await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveText(item);
}

/** Eine Aktion in der Fußzeile der offenen Liste (OptionList), etwa „Neuen Kunden anlegen“: ein Knopf, keine Option */
export const footerAction = (page: Page, name: string | RegExp): Locator =>
  page.getByRole("group", { name: "Aktionen", exact: true }).getByRole("button", { name, exact: typeof name === "string" });

/** Die aufgeklappte Liste einer Auswahl, über `aria-controls` des Knopfs */
export async function optionList(field: Locator): Promise<Locator> {
  await expect(field).toHaveAttribute("aria-expanded", "true");
  const id = await field.getAttribute("aria-controls");
  return field.page().locator(`[id="${id}"]`);
}
