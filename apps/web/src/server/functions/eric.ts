import { currentYear } from "@haben/core";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { checkFormats, isValidIdnr } from "@haben/elster";
import { loadCompany } from "../modules/stammdaten/index.ts";
import { confirmElsterDatenschutz, elsterClient, elsterMode, ericStatus, PRODUKT_VERSION, PRUEFEN, startEricInstall, zugang } from "../modules/elster/index.ts";
import { env } from "../env.ts";
import { authMiddleware } from "../middleware.ts";

export const getEricStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(() => ericStatus());

/** Bestätigt die Datenschutzhinweise der Finanzverwaltung (ERiC-Lizenz § 5) */
export const confirmElsterPrivacy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await confirmElsterDatenschutz(context.user.id);
    return { ok: true };
  });

export const installEricLibrary = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ version: z.string().trim().max(20), acceptLicense: z.literal(true, "Bitte den Nutzungsbedingungen von ERiC zustimmen.") }))
  .handler(async ({ data, context }) => {
    startEricInstall(data.version);
    console.log(`ERiC-Download ${data.version} gestartet von ${context.user.id}`);
    return { ok: true };
  });

/**
 * Lässt ERiC die Nachrichten von Belegabruf, Berechtigung und Postfach lokal prüfen, ohne zu senden.
 * Mit den eigenen persönlichen Angaben, sonst mit Beispielwerten.
 */
export const checkElsterFormats = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async () => {
    // Mit ERiC ohne eigene Hersteller-ID lehnt das Gateway schon die lokale Prüfung ab
    const client = elsterClient();
    const { herstellerId } = zugang(client, "validate", env().ELSTER_HERSTELLER_ID, PRUEFEN);
    const company = await loadCompany();
    const a = company.taxpayer.a;
    const own = a && isValidIdnr(a.idnr);
    const results = await checkFormats(client, {
      idnr: own ? a.idnr : "65929970489",
      geburtsdatum: own ? a.geburtsdatum : "1985-04-12",
      datenlieferant: (own ? `${a.vorname} ${a.name}` : company.name) || "Haben",
      herstellerId,
      veranlagungsjahr: currentYear() - 1,
      produktVersion: PRODUKT_VERSION,
    });
    return { mode: elsterMode(), results };
  });
