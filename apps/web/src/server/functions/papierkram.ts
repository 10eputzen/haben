import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "../middleware.ts";
import {
  cancelPapierkramImport as cancelPapierkram,
  removePapierkramKey,
  savePapierkramKey,
  startPapierkramImport as startPapierkram,
} from "../modules/archiv/index.ts";

/* Umzug aus Papierkram: Zugang und Abruf. Status und Übersicht liefern getMigration in archive.ts und getImportStatus in umzug-status.ts. */

export const savePapierkramLogin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      domain: z.string().trim().min(1, "Subdomain fehlt").max(200),
      apiKey: z.string().trim().min(1, "API-Schlüssel fehlt").max(1024),
    }),
  )
  .handler(async ({ data, context }) => savePapierkramKey(context.user.id, data));

export const removePapierkramLogin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await removePapierkramKey(context.user.id);
    return { ok: true };
  });

export const startPapierkramImport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => ({ id: await startPapierkram(context.user.id) }));

export const cancelPapierkramImport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => ({ cancelled: cancelPapierkram(data.id) }));
