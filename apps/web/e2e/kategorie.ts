import { EINNAHME_KATEGORIEN, EXPENSE_CATEGORIES, type EinnahmeKategorie, type ExpenseCategory } from "@haben/core";
import { expect, type Locator } from "@playwright/test";
import { searchCombobox } from "./einrichtung.ts";

type Kategorie = ExpenseCategory | EinnahmeKategorie;

const maskiert = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, (zeichen) => `\\${zeichen}`);
const istEinnahme = (key: Kategorie): key is EinnahmeKategorie => Object.hasOwn(EINNAHME_KATEGORIEN, key);

/** Der Name der Kategorie, ohne die Nummer des Kontos */
const name = (key: Kategorie): string => (istEinnahme(key) ? EINNAHME_KATEGORIEN[key].label : EXPENSE_CATEGORIES[key].label);

/**
 * Was das Suchfeld für den Schlüssel zeigt: bei Ausgaben die Nummer des Kontos und der Name, „4920 · Telefon“ in SKR03
 * (#1438); Einnahmen und Anlagegut ohne Nummer: das Erlöskonto hängt am Steuersatz, das Anlagekonto an der Art
 */
export const kategorieName = (key: Kategorie): RegExp =>
  new RegExp(istEinnahme(key) || key === "anlage" ? `^${maskiert(name(key))}$` : `^[0-9]{4} · ${maskiert(name(key))}$`);

/**
 * Kategorie im Suchfeld wählen: Name eintippen und den Treffer anklicken (das Feld ist kein <select> mehr). Am Handy öffnet
 * das Feld ein Blatt mit eigenem Suchfeld (searchCombobox); das Blatt steht im DOM neben dem Feld, die Treffer also auch.
 * Die Hülle wird, wo es eine gibt, über die id gesucht: Bei offenem Blatt fände `feld` (getByLabel) auch Blatt und Suchfeld
 */
export async function waehleKategorie(feld: Locator, key: Kategorie): Promise<void> {
  const id = await feld.getAttribute("id");
  const wrapper = (id ? feld.page().locator(`[id="${id}"]`) : feld).locator("xpath=..");
  if ((await feld.getAttribute("aria-haspopup")) === "dialog") await searchCombobox(feld, name(key));
  else {
    await feld.click();
    await feld.fill(name(key));
  }
  // Der Eintrag nennt neben der Bezeichnung auch die Gruppe, daher nicht über den ganzen Text der Zeile
  await wrapper
    .getByRole("option")
    .filter({ has: feld.page().getByText(kategorieName(key)) })
    .click();
  await expect(feld).toHaveValue(kategorieName(key));
}
