import { mapPapierkramInvoice, PapierkramApiError, type PapierkramClient, type PapierkramRecord } from "@haben/import";
import { and, eq } from "drizzle-orm";
import { withActor } from "../../db/actor.ts";
import { db, schema } from "../../db/index.ts";
import type { LegacyPayment, LexofficeImportProgress } from "../../db/schema.ts";
import { UserError } from "../../errors.ts";
import { recordFileState } from "./dateistand.ts";
import { attachVoucherFiles, type LegacyOriginalFile, storeLegacyVoucher } from "./legacy-store.ts";
import { papierkramContactId } from "./papierkram-kontakte.ts";
import { fallbackName } from "./umzug-gemeinsam.ts";

export async function importPapierkramInvoices(
  actor: string,
  importId: string,
  domain: string,
  client: PapierkramClient,
  progress: LexofficeImportProgress,
  signal: AbortSignal,
  save: () => Promise<void>,
): Promise<void> {
  const known = await db
    .select({ id: schema.lexofficeVouchers.id, key: schema.lexofficeVouchers.lexofficeId })
    .from(schema.lexofficeVouchers)
    .where(eq(schema.lexofficeVouchers.source, "papierkram"));
  const byKey = new Map(known.map(({ id, key }) => [key, id]));
  for await (const entry of client.list("invoices")) {
    signal.throwIfAborted();
    if (entry.state === "draft") continue;
    const externalId = `papierkram/${domain}/invoice/${entry.id}`;
    progress.listed += 1;
    const knownId = byKey.get(externalId);
    try {
      if (knownId) {
        progress.files += await retryInvoicePdf(actor, importId, client, entry, knownId);
        progress.skipped += 1;
      } else {
        const raw = await client.detail("invoices", entry.id);
        const row = await importInvoice(actor, importId, domain, externalId, client, raw);
        if (row) {
          progress.files += row.files;
          progress.imported += 1;
        } else progress.skipped += 1;
      }
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof PapierkramApiError && [401, 403, 429].includes(error.status)) throw error;
      if (!(error instanceof UserError || error instanceof PapierkramApiError)) throw error;
      progress.failed.push({ lexofficeId: externalId, number: typeof entry.invoice_no === "string" ? entry.invoice_no : "", message: error.message });
    }
    await save();
  }
}

async function fetchInvoicePdf(client: PapierkramClient, raw: PapierkramRecord, number: string) {
  try {
    const pdf = await client.pdf("invoices", raw.id);
    const file: LegacyOriginalFile = {
      ...pdf,
      filename: pdf.filename ?? fallbackName({ number, lexofficeId: String(raw.id) }, "pdf", pdf.bytes),
      role: "pdf",
      sourceFileId: null,
    };
    return { file, reason: null };
  } catch (error) {
    // Ein nicht lieferbares PDF bleibt nachladbar. Netzwerk-, Anmelde- und Kontingentfehler sollen den Lauf pausieren.
    if (!(error instanceof PapierkramApiError) || ![200, 404].includes(error.status)) throw error;
    return { file: null, reason: error.message };
  }
}

async function retryInvoicePdf(actor: string, importId: string, client: PapierkramClient, raw: PapierkramRecord, voucherId: string) {
  const [present] = await db
    .select({ id: schema.lexofficeVoucherFiles.id })
    .from(schema.lexofficeVoucherFiles)
    .where(and(eq(schema.lexofficeVoucherFiles.voucherId, voucherId), eq(schema.lexofficeVoucherFiles.role, "pdf")))
    .limit(1);
  if (present) return 0;
  const { file } = await fetchInvoicePdf(client, raw, typeof raw.invoice_no === "string" ? raw.invoice_no : "");
  if (!file) return 0;
  return withActor(actor, async (tx) => {
    const files = await attachVoucherFiles(tx, voucherId, [file]);
    if (files)
      await recordFileState(
        tx,
        voucherId,
        { state: "nachgeladen", role: "pdf", sourceFileId: null, message: "Original-PDF aus Papierkram nachgeladen." },
        { actor, importId },
      );
    return files;
  });
}

async function importInvoice(actor: string, importId: string, domain: string, externalId: string, client: PapierkramClient, raw: PapierkramRecord) {
  if (raw.state === "draft") return null;
  let mapped: ReturnType<typeof mapPapierkramInvoice>;
  try {
    mapped = mapPapierkramInvoice(raw);
  } catch (error) {
    throw new UserError(error instanceof Error ? error.message : "Die Papierkram-Rechnungsdaten sind ungültig.");
  }
  const { contactLexofficeId, fileIds: _fileIds, categories, ...voucher } = mapped.voucher;
  if (!voucher.number) throw new UserError("Die Papierkram-Rechnung hat keine Rechnungsnummer.");
  const payment: LegacyPayment | null = mapped.payment.paidDate ? { status: "balanced", openAmount: 0, paidDate: mapped.payment.paidDate, items: [] } : null;
  const { file, reason } = await fetchInvoicePdf(client, raw, voucher.number);
  return withActor(actor, async (tx) => {
    const [contact] = contactLexofficeId
      ? await tx
          .select({ id: schema.contacts.id })
          .from(schema.contacts)
          .where(eq(schema.contacts.papierkramId, papierkramContactId(domain, contactLexofficeId)))
      : [];
    const row = await storeLegacyVoucher(
      tx,
      {
        ...voucher,
        lexofficeId: externalId,
        source: "papierkram",
        importId,
        contactId: contact?.id ?? null,
        raw,
        categories: categories.map((item) => ({ ...item, name: item.categoryId })),
        payment,
      },
      file ? [file] : [],
    );
    if (row && reason)
      await recordFileState(tx, row.id, { state: "abruf_fehlgeschlagen", role: "pdf", sourceFileId: null, message: reason }, { actor, importId });
    return row;
  });
}
