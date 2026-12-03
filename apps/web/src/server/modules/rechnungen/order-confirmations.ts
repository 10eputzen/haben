import { computeInvoice, documentDiscountProblem, formatEuro, lineAmount, lineDiscountProblem, outgoingTaxIssues, treatmentIssues, UNITS } from "@haben/core";
import { buildNumberedConfirmationPdf, type NumberedConfirmationDocument } from "@haben/dokumente";
import { and, count, desc, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { ERSTES_JAHR, LETZTES_JAHR } from "../../../lib/jahre.ts";
import { withActor } from "../../db/actor.ts";
import { db, schema, type Tx } from "../../db/index.ts";
import { UserError } from "../../errors.ts";
import {
  contactRoleProblem,
  loadCompany,
  loadLetterhead,
  loadUnitCodes,
  sellerIssues,
  standardTexte,
  withCustomLayout,
  type Company,
} from "../stammdaten/index.ts";
import { bestaetigungMitPlatzhaltern, mitVorlage } from "./beleg-platzhalter.ts";
import { invoiceDraftLineSchema } from "./draft-line.ts";
import { effectivePriceMode } from "./draft-schema.ts";
import type { ExternalReference } from "./external-reference.ts";
import { buyerFrom, sellerFrom, withCurrentBuyer, withCurrentSeller } from "./invoice-document.ts";
import { acceptedQuote } from "./order-documents.ts";
import { documentReferences } from "./order-references.ts";
import { quoteDocumentFor, quoteDraftSchema } from "./quotes.ts";
import { outgoingTaxColumns } from "./tax-details.ts";

const issueDate = z.iso.date().refine((date) => {
  const year = Number(date.slice(0, 4));
  return year >= ERSTES_JAHR && year <= LETZTES_JAHR;
}, `Das Belegdatum muss zwischen ${ERSTES_JAHR} und ${LETZTES_JAHR} liegen.`);
const fields = quoteDraftSchema.shape;
export const directConfirmationSchema = z.strictObject({
  issueDate: issueDate.optional(),
  contactId: z.uuid(),
  lines: z.array(invoiceDraftLineSchema.strict()).min(1, "Mindestens eine Position eintragen.").max(200),
  serviceFrom: fields.serviceFrom.optional(),
  serviceTo: fields.serviceTo.optional(),
  buyerOrderReference: fields.buyerOrderReference,
  sellerOrderReference: fields.sellerOrderReference,
  intro: fields.intro.removeDefault().optional(),
  note: fields.note.optional(),
  language: fields.language.removeDefault().optional(),
  priceMode: fields.priceMode,
  taxTreatment: fields.taxTreatment.removeDefault().optional(),
  taxDetails: fields.taxDetails,
  exemptionReason: fields.exemptionReason,
  discount: fields.discount,
});

export const confirmationFromQuoteSchema = z.strictObject({ issueDate: issueDate.optional(), quoteId: z.uuid() });
export const orderConfirmationInputSchema = z.union([directConfirmationSchema, confirmationFromQuoteSchema]);
type OrderConfirmationInput = z.output<typeof orderConfirmationInputSchema>;
type DirectInput = z.output<typeof directConfirmationSchema>;
type ConfirmationContent = Omit<NumberedConfirmationDocument, "number" | "issueDate">;
export class OrderConfirmationError extends UserError {}

function checkLines(input: DirectInput) {
  if (input.serviceFrom && input.serviceTo && input.serviceFrom > input.serviceTo) {
    throw new OrderConfirmationError("Der Leistungszeitraum endet vor seinem Beginn.");
  }
  const absoluteSum = input.lines.reduce((sum, line) => sum + Math.abs(lineAmount(line.quantity, line.unitPrice)), 0);
  if (absoluteSum > 2_000_000_000) throw new OrderConfirmationError(`Die Zeilenbeträge dürfen zusammen höchstens ${formatEuro(2_000_000_000)} betragen.`);
  for (const [index, line] of input.lines.entries()) {
    const problem = lineDiscountProblem(line);
    if (problem) throw new OrderConfirmationError(`Position ${index + 1}: ${problem}.`);
  }
  const problem = documentDiscountProblem(input.lines, input.discount);
  if (problem) throw new OrderConfirmationError(`${problem}.`);
}

async function directContent(tx: Tx, company: Company, standard: { kopf: string; fuss: string }, input: DirectInput): Promise<ConfirmationContent> {
  checkLines(input);
  const problem = await contactRoleProblem(tx, input.contactId, "kunde");
  if (problem) throw new OrderConfirmationError(problem);
  const [contact] = await tx.select().from(schema.contacts).where(eq(schema.contacts.id, input.contactId));
  if (!contact) throw new OrderConfirmationError("Kontakt nicht gefunden.");
  const customUnits = await loadUnitCodes(tx);
  const unknown = input.lines.find((line) => !Object.hasOwn(UNITS, line.unit) && !Object.hasOwn(customUnits, line.unit));
  if (unknown) throw new OrderConfirmationError(`Unbekannte Einheit „${unknown.unit}“. Unter Einstellungen › Rechnungen › Einheiten anlegen.`);
  const { taxTreatment, taxDetails, exemptionReason } = outgoingTaxColumns({
    ...input,
    taxTreatment: input.taxTreatment ?? (company.kleinunternehmer ? "kleinunternehmer" : "regulaer"),
  });
  const issues = [
    ...outgoingTaxIssues(taxTreatment, taxDetails, company.kleinunternehmer),
    ...treatmentIssues(taxTreatment, {
      rates: input.lines.map((line) => line.taxRate),
      sellerUstId: company.ustId,
      buyerUstId: contact.ustId,
      buyerCountry: contact.land,
      buyerPostalCode: contact.plz,
      foreignPlace: taxDetails?.foreignPlace,
      exemptionReason,
    }),
    ...(taxTreatment === "steuerfrei" && !exemptionReason ? ["Befreiungsvorschrift fehlt"] : []),
  ];
  if (issues.length > 0) throw new OrderConfirmationError(issues.join(" · "));
  const priceMode = effectivePriceMode({ ...input, taxTreatment });
  const { totals, lineNets } = computeInvoice(input.lines, priceMode, input.discount);
  return {
    seller: sellerFrom(company),
    buyer: buyerFrom(contact),
    language: input.language ?? contact.language,
    priceMode,
    taxTreatment,
    exemptionReason,
    ...(input.serviceFrom ? { serviceFrom: input.serviceFrom } : {}),
    ...(input.serviceTo ? { serviceTo: input.serviceTo } : {}),
    ...documentReferences({ ...input, despatchAdviceReference: "" }),
    intro: input.intro ?? standard.kopf,
    note: input.note ?? standard.fuss,
    lines: input.lines.map(({ discount, ...line }, index) => ({
      ...line,
      position: index + 1,
      net: lineNets[index]!,
      ...(discount ? { discount } : {}),
    })),
    ...(input.discount ? { discount: input.discount } : {}),
    totals,
  };
}

async function quoteContent(tx: Tx, company: Company, standard: { kopf: string; fuss: string }, quoteId: string, selection?: number[]) {
  const { quote, lines, choices } = await acceptedQuote(quoteId, tx);
  if (selection && selection.join(",") !== choices.join(",")) {
    throw new OrderConfirmationError("Die Auswahl des Angebots hat sich geändert. Lade das Formular neu.");
  }
  const buyer = await withCurrentBuyer(tx, quote.buyer, quote.contactId);
  const seller = withCurrentSeller(quote.seller, company);
  const texte = mitVorlage(quote);
  const {
    number,
    issueDate,
    validUntil: _validUntil,
    ...content
  } = quoteDocumentFor({ ...quote, intro: texte.intro || standard.kopf, note: texte.note || standard.fuss }, lines, seller, buyer, quote.number, {
    choices,
    withPlan: quote.paymentPlanInConfirmation,
  });
  return { contactId: quote.contactId, content: { ...content, quoteReference: { number, issueDate } } satisfies ConfirmationContent };
}

const table = schema.orderConfirmations;
const summaryColumns = {
  id: table.id,
  number: table.number,
  issueDate: table.issueDate,
  contactId: table.contactId,
  quoteId: table.quoteId,
  externalSource: table.externalSource,
  externalId: table.externalId,
  createdAt: table.createdAt,
  customer: sql<string>`${table.document} #>> '{buyer,name}'`,
  net: sql<number>`(${table.document} #>> '{totals,net}')::bigint`.mapWith(Number),
  gross: sql<number>`(${table.document} #>> '{totals,gross}')::bigint`.mapWith(Number),
};

function byReference(reference: ExternalReference) {
  return and(eq(table.externalSource, reference.externalSource), eq(table.externalId, reference.externalId));
}

/** Nummer und PDF werden gemeinsam abgelegt. Der Transaktions-Lock schützt den Nummernkreis und Wiederholungen. */
export async function createOrderConfirmation(
  actor: string,
  input: OrderConfirmationInput,
  today: string,
  key: { reference: ExternalReference } | { id: string; selection?: number[] },
) {
  return withActor(actor, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('haben.auftragsbestaetigungen'))`);
    const match = "reference" in key ? byReference(key.reference) : eq(table.id, key.id);
    const [existing] = await tx.select(summaryColumns).from(table).where(match);
    if (existing) return { confirmation: existing, created: false };

    const issueDate = input.issueDate ?? today;
    const quoteId = "quoteId" in input ? input.quoteId : null;
    const company = await loadCompany(tx);
    const issues = sellerIssues(company, false);
    if (issues.length > 0) throw new OrderConfirmationError(`Firmendaten: ${issues.join(" · ")}.`);
    const standard = await standardTexte("auftragsbestaetigung", tx);
    const { content, contactId } =
      "quoteId" in input
        ? await quoteContent(tx, company, standard, input.quoteId, "reference" in key ? undefined : key.selection)
        : { content: await directContent(tx, company, standard, input), contactId: input.contactId };
    if (content.lines.length === 0) throw new OrderConfirmationError("Keine Positionen bestätigt.");
    if (content.totals.gross < 0) throw new OrderConfirmationError("Die Auftragssumme darf nicht negativ sein.");

    const numberYear = Number(issueDate.slice(0, 4));
    const [last] = await tx
      .select({ counter: table.numberCounter })
      .from(table)
      .where(eq(table.numberYear, numberYear))
      .orderBy(desc(table.numberCounter))
      .limit(1);
    const numberCounter = (last?.counter ?? 0) + 1;
    const number = `AB-${issueDate.slice(0, 4)}-${String(numberCounter).padStart(3, "0")}`;
    const document = bestaetigungMitPlatzhaltern({ ...content, issueDate, number });
    const pdf = await withCustomLayout(
      "auftragsbestaetigung",
      await loadLetterhead(tx),
      (letterhead) => buildNumberedConfirmationPdf({ ...document, ...letterhead }),
      tx,
    );
    const [confirmation] = await tx
      .insert(table)
      .values({
        ...("reference" in key ? key.reference : { id: key.id }),
        number,
        numberYear,
        numberCounter,
        issueDate,
        contactId,
        quoteId,
        document,
        pdf: Buffer.from(pdf),
      })
      .returning(summaryColumns);
    return { confirmation: confirmation!, created: true };
  });
}

export async function getOrderConfirmation(id: string) {
  const [row] = await db.select(summaryColumns).from(table).where(eq(table.id, id));
  return row ?? null;
}

export async function confirmationQuotePreview(id: string) {
  const { quote, lines, choices } = await acceptedQuote(id);
  const doc = quoteDocumentFor(quote, lines, quote.seller, quote.buyer, quote.number, { choices, withPlan: quote.paymentPlanInConfirmation });
  return { id, number: quote.number, customer: quote.buyer.name, gross: doc.totals.gross, lines: doc.lines, selection: choices };
}

export async function listOrderConfirmations(query: { limit: number; offset: number; reference?: ExternalReference; search?: string }) {
  const filter = and(
    query.reference ? byReference(query.reference) : undefined,
    query.search
      ? or(...[table.number, summaryColumns.customer, table.externalId].map((field) => sql`strpos(lower(${field}), lower(${query.search})) > 0`))
      : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db.select(summaryColumns).from(table).where(filter).orderBy(desc(table.numberYear), desc(table.numberCounter)).limit(query.limit).offset(query.offset),
    db.select({ count: count() }).from(table).where(filter),
  ]);
  return { data: rows, total: total!.count, limit: query.limit, offset: query.offset };
}

export async function loadOrderConfirmationPdf(id: string) {
  const [row] = await db
    .select({ pdf: table.pdf, number: table.number, language: sql<string>`${table.document} ->> 'language'` })
    .from(table)
    .where(eq(table.id, id));
  if (!row) return null;
  return { pdf: row.pdf, filename: `${row.language === "en" ? "Order-confirmation" : "Auftragsbestaetigung"}-${row.number}.pdf` };
}
