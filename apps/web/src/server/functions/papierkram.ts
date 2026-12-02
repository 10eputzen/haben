import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { UserError } from "../errors.ts";
import { MAX_DOCUMENT_SIZE } from "../grenzen.ts";
import { authMiddleware } from "../middleware.ts";
import {
  cancelPapierkramImport as cancelPapierkram,
  attachPapierkramOriginal,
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

export const uploadPapierkramOriginal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    if (!(input instanceof FormData)) throw new UserError("FormData erwartet.");
    const upload = input.get("file");
    const file = upload instanceof File && upload.size > 0 ? upload : null;
    if (file && file.size > MAX_DOCUMENT_SIZE) throw new UserError("Die Originaldatei ist größer als 20 MB.");
    return { id: z.uuid().parse(input.get("id")), file, confirmed: input.get("confirmed") === "on" };
  })
  .handler(async ({ data, context }) => {
    const file = data.file ? { filename: data.file.name, bytes: new Uint8Array(await data.file.arrayBuffer()) } : null;
    return attachPapierkramOriginal(context.user.id, data.id, file, data.confirmed);
  });
