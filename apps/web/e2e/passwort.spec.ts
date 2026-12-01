import { type Browser, expect, type Page, test } from "@playwright/test";
import { USER } from "./daten.ts";
import { authenticatorPruefen } from "./authenticator.ts";
import { axeVerstoesse, einrichten, gehe } from "./einrichtung.ts";

// Der zweite Test baut auf dem neuen Passwort des ersten auf
test.describe.configure({ mode: "serial" });

const NEUES_PASSWORT = "mein-neues-e2e-passwort";

/**
 * Eigener Browser mit eigenem virtuellen Authenticator, also ein eigenes Gerät mit eigenem Passkey. Mit eigener
 * Client-Adresse, sonst greift nach dem ersten Test die Begrenzung auf drei Anmeldeversuche in zehn Sekunden.
 */
async function geraet(browser: Browser, baseURL: string | undefined, adresse: string) {
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": adresse } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });
  return { context, page };
}

async function anmelden(page: Page, password: string) {
  await gehe(page, "/login");
  await page.getByRole("button", { name: "Passwort verwenden" }).click();
  await page.getByLabel("E-Mail").fill(USER.email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Mit Passwort anmelden" }).click();
}

async function mitPasskeyAnmelden(page: Page) {
  await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test("Authenticator schützt die Passwort-Anmeldung, Passkeys melden ohne zweiten Schritt an", async ({ page, browser, baseURL }) => {
  await einrichten(page);
  const second = await browser.newContext({ baseURL });
  try {
    const otherPage = await second.newPage();
    await anmelden(otherPage, USER.password);
    await expect(otherPage).not.toHaveURL(/\/login/);

    // Virtueller Chromium-Authenticator, damit Registrierung und Anmeldung die WebAuthn-Prüfung durchlaufen.
    // https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/
    const cdp = await second.newCDPSession(otherPage);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
    });
    await gehe(otherPage, "/einstellungen?bereich=sicherheit");
    const passkeys = otherPage.getByRole("region", { name: "Passkeys" });
    await passkeys.getByRole("button", { name: "Passkey hinzufügen" }).click();
    await expect(passkeys.getByText("Passkey hinzugefügt.")).toBeVisible();
    await second.clearCookies();
    await gehe(otherPage, "/login");
    await mitPasskeyAnmelden(otherPage);

    await gehe(page, "/einstellungen?bereich=sicherheit");
    const card = page.getByRole("region", { name: "Passwort ändern" });
    const newPassword = NEUES_PASSWORT;
    await card.getByLabel("Bisheriges Passwort").fill("ein-falsches-passwort");
    await card.getByLabel("Neues Passwort", { exact: true }).fill(newPassword);
    await card.getByLabel("Neues Passwort bestätigen").fill(newPassword);
    await card.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(card.getByRole("alert")).toHaveText("Das bisherige Passwort stimmt nicht.");

    await card.getByLabel("Bisheriges Passwort").fill(USER.password);
    await card.getByLabel("Neues Passwort bestätigen").fill("abweichendes-e2e-passwort");
    await card.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(card.getByRole("alert")).toHaveText("Die neuen Passwörter stimmen nicht überein.");

    await card.getByLabel("Neues Passwort bestätigen").fill(newPassword);
    await card.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(page).toHaveURL(/\/login/);
    await gehe(page, "/einstellungen?bereich=sicherheit");
    await expect(page).toHaveURL(/\/login/);

    await gehe(otherPage, "/einstellungen?bereich=sicherheit");
    await expect(otherPage).toHaveURL(/\/login/);
    await mitPasskeyAnmelden(otherPage);

    await cdp.send("WebAuthn.disable");
    await second.clearCookies();
    await anmelden(otherPage, USER.password);
    await expect(otherPage.getByRole("alert")).toBeVisible();
    await anmelden(otherPage, newPassword);
    await expect(otherPage).not.toHaveURL(/\/login/);
    await authenticatorPruefen(otherPage, newPassword);
  } finally {
    await second.close();
  }
});

test("Nur mit Passkey anmelden: ab zwei Passkeys, meldet überall ab, Passwort abgelehnt wie ein falsches (#2280)", async ({ browser, baseURL }) => {
  const laptop = await geraet(browser, baseURL, "192.0.2.10");
  const handy = await geraet(browser, baseURL, "192.0.2.11");
  // Ohne Passkey: In den beiden Geräten wählt das Autofill im Feld E-Mail den Passkey von selbst
  const fremd = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": "192.0.2.12" } });
  try {
    const { page } = laptop;
    await anmelden(page, NEUES_PASSWORT);
    await expect(page).not.toHaveURL(/\/login/);
    await gehe(page, "/einstellungen?bereich=sicherheit");
    const passkeys = page.getByRole("region", { name: "Passkeys" });
    // Die beiden Passkeys aus dem ersten Test (einer davon aus authenticatorPruefen) liegen auf Geräten, die es nicht
    // mehr gibt. Die Liste lädt erst im Browser und nach dem Entfernen neu: count() sähe sie zu früh, toHaveCount wartet
    const entfernen = passkeys.getByRole("button", { name: "Entfernen" });
    await expect(entfernen).toHaveCount(2);
    for (const uebrig of [1, 0]) {
      await entfernen.first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
      await expect(entfernen).toHaveCount(uebrig);
    }
    const nurPasskey = passkeys.getByRole("button", { name: "Nur mit Passkey anmelden" });
    await expect(nurPasskey).toBeDisabled();
    await expect(nurPasskey).toHaveAccessibleDescription(/Lege zwei Passkeys an/);
    await passkeys.getByRole("button", { name: "Passkey hinzufügen" }).click();
    await expect(passkeys.getByText("Passkey hinzugefügt.")).toBeVisible();
    await expect(nurPasskey).toHaveAccessibleDescription(/Lege einen weiteren Passkey an/);

    await anmelden(handy.page, NEUES_PASSWORT);
    await expect(handy.page).not.toHaveURL(/\/login/);
    await gehe(handy.page, "/einstellungen?bereich=sicherheit");
    await handy.page.getByRole("region", { name: "Passkeys" }).getByRole("button", { name: "Passkey hinzufügen" }).click();
    await expect(handy.page.getByText("Passkey hinzugefügt.")).toBeVisible();

    await gehe(page, "/einstellungen?bereich=sicherheit");
    await expect(nurPasskey).toBeEnabled();
    expect(await axeVerstoesse(page), "Sicherheit, Passwort offen").toEqual([]);
    await nurPasskey.click();
    const dialog = page.getByRole("dialog", { name: "Nur mit Passkey anmelden?" });
    await expect(dialog).toContainText("auf allen Geräten abgemeldet");
    await expect(dialog).toContainText("local-owner.ts");
    await dialog.getByRole("button", { name: "Passwort abschalten" }).click();
    await expect(page).toHaveURL(/\/login/);
    await gehe(handy.page, "/einstellungen?bereich=sicherheit");
    await expect(handy.page).toHaveURL(/\/login/);

    // Das richtige Passwort gibt keine Sitzung, und die Meldung gleicht der beim falschen
    const passwortSeite = await fremd.newPage();
    await anmelden(passwortSeite, "ein-falsches-passwort");
    const falsch = await passwortSeite.getByRole("alert").textContent();
    await anmelden(passwortSeite, NEUES_PASSWORT);
    await expect(passwortSeite.getByRole("alert")).toHaveText(falsch!);
    await gehe(passwortSeite, "/einstellungen?bereich=sicherheit");
    await expect(passwortSeite).toHaveURL(/\/login/);
    await gehe(page, "/login");
    await mitPasskeyAnmelden(page);

    await gehe(page, "/einstellungen?bereich=sicherheit");
    await expect(passkeys).toContainText("Abgeschaltet: Du meldest dich nur mit Passkey an.");
    await expect(passkeys).toContainText("Solange du dich nur mit Passkey anmeldest, bleiben mindestens zwei Passkeys.");
    // Erst die geladene Liste, sonst fehlt „Entfernen“ schon, weil noch kein Passkey da ist
    await expect(passkeys.getByText(/^angelegt /)).toHaveCount(2);
    await expect(entfernen).toHaveCount(0);
    expect(await axeVerstoesse(page), "Sicherheit, nur Passkey").toEqual([]);
    await passkeys.getByRole("button", { name: "Passwort wieder zulassen" }).click();
    await expect(passkeys.getByText("Die Anmeldung mit Passwort geht wieder.")).toBeVisible();
    await expect(entfernen).toHaveCount(2);

    await anmelden(passwortSeite, NEUES_PASSWORT);
    await expect(passwortSeite).not.toHaveURL(/\/login/);
  } finally {
    await laptop.context.close();
    await handy.context.close();
    await fremd.close();
  }
});
