import { computeInvoiceTotals, formatEuro, formatQuantity, type PriceMode } from "@haben/core";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type FormEvent, useRef, useState } from "react";
import { z } from "zod";
import { ConfirmDialog } from "../../../components/ConfirmDialog.tsx";
import { ContactCombobox, savedAsChoice } from "../../../components/ContactCombobox.tsx";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { NewContactDialog } from "../../../components/NewContactDialog.tsx";
import { NoticeBanner } from "../../../components/NoticeBanner.tsx";
import { newLine, parseLine, RecurringLineRow } from "../../../components/RecurringLines.tsx";
import { TextBlockField } from "../../../components/TextBlockField.tsx";
import { positionenFehler, positionsSchluessel } from "../../../lib/editor-lines.ts";
import { ERSTES_JAHR, LETZTES_JAHR } from "../../../lib/jahre.ts";
import { menueGruppe } from "../../../lib/menue-gruppe.ts";
import { useAction } from "../../../lib/use-action.ts";
import { useFokusNachSperre } from "../../../lib/use-fokus-nach-sperre.ts";
import { datumFehler, useSubmitCheck } from "../../../lib/use-submit-check.ts";
import { finalizeOrderConfirmation, getNewOrderConfirmation } from "../../../server/functions/order-confirmations.ts";

export const Route = createFileRoute("/_app/auftragsbestaetigungen/neu")({
  validateSearch: z.object({ angebot: z.uuid().optional() }),
  loaderDeps: ({ search }) => ({ angebot: search.angebot }),
  loader: ({ deps }) => getNewOrderConfirmation({ data: deps.angebot ?? null }),
  head: () => ({ meta: [{ title: "Neue Auftragsbestätigung · Haben" }] }),
  component: OrderConfirmationPage,
});

type NewConfirmation = Awaited<ReturnType<typeof getNewOrderConfirmation>>;
const MIN_ISSUE_DATE = `${ERSTES_JAHR}-01-01`;
const MAX_ISSUE_DATE = `${LETZTES_JAHR}-12-31`;

function OrderConfirmationPage() {
  const data = Route.useLoaderData();
  return <ConfirmationForm key={data.quote?.id ?? "direkt"} data={data} />;
}

/** Je geöffnetem Formular ein Schlüssel; getRandomValues funktioniert auch auf lokalen HTTP-Installationen. */
function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function useConfirmation(data: NewConfirmation) {
  const navigate = Route.useNavigate();
  const finalize = useServerFn(finalizeOrderConfirmation);
  const { busy, notice, run } = useAction();
  const { direct, quote } = data;
  // Nach dem Neuladen der Kundenauswahl bleibt der Schlüssel für einen erneuten Schreibversuch gleich.
  const requestId = useRef<string | null>(null);
  const [contactId, setContactId] = useState("");
  const [newName, setNewName] = useState<string | null>(null);
  const [newContact, setNewContact] = useState<ReturnType<typeof savedAsChoice> | null>(null);
  const [issueDate, setIssueDate] = useState(data.issueDate);
  const [serviceFrom, setServiceFrom] = useState("");
  const [serviceTo, setServiceTo] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [priceMode, setPriceMode] = useState<PriceMode>("netto");
  const [intro, setIntro] = useState(direct?.texts.kopf ?? "");
  const [note, setNote] = useState(direct?.texts.fuss ?? "");
  const [lines, setLines] = useState(() => [newLine(undefined)]);
  const [confirming, setConfirming] = useState(false);
  const special = direct?.kleinunternehmer ?? false;
  const parsed = lines.map((line) => parseLine(line, special));
  const contacts = direct?.contacts ?? [];
  const allContacts = newContact && !contacts.some((contact) => contact.id === newContact.id) ? [...contacts, newContact] : contacts;
  const check = useSubmitCheck<string>({
    contact: direct && !contactId ? "Wähle einen Kunden." : null,
    date: datumFehler(issueDate, MIN_ISSUE_DATE, MAX_ISSUE_DATE),
    serviceTo: serviceFrom && serviceTo && serviceFrom > serviceTo ? "Das Ende liegt vor dem Beginn." : null,
    ...(direct ? positionenFehler(lines) : {}),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && check.check()) setConfirming(true);
  }

  function save() {
    const input = quote
      ? { quoteId: quote.id, issueDate }
      : {
          contactId,
          issueDate,
          serviceFrom: serviceFrom || null,
          serviceTo: serviceTo || null,
          buyerOrderReference: orderNumber,
          priceMode,
          intro,
          note,
          lines: parsed.map(({ valid: _valid, ...line }) => line),
        };
    void run(async () => {
      requestId.current ??= newRequestId();
      const confirmation = await finalize({ data: { requestId: requestId.current, input, selection: quote?.selection } });
      await navigate({ to: "/auftragsbestaetigungen", search: { suche: confirmation.number } });
    });
  }

  return {
    busy,
    notice,
    direct,
    quote,
    contactId,
    setContactId,
    allContacts,
    newName,
    setNewName,
    setNewContact,
    issueDate,
    setIssueDate,
    serviceFrom,
    setServiceFrom,
    serviceTo,
    setServiceTo,
    orderNumber,
    setOrderNumber,
    priceMode,
    setPriceMode,
    intro,
    setIntro,
    note,
    setNote,
    lines,
    setLines,
    special,
    parsed,
    check,
    submit,
    save,
    confirming,
    setConfirming,
  };
}

type ConfirmationFormState = ReturnType<typeof useConfirmation>;

function ConfirmationForm({ data }: { data: NewConfirmation }) {
  const form = useConfirmation(data);
  const { busy, quote, direct, check, notice } = form;
  useFokusNachSperre(busy);
  const buyer = quote?.customer ?? form.allContacts.find((contact) => contact.id === form.contactId)?.name ?? "";
  const total = quote?.gross ?? computeInvoiceTotals(form.parsed, form.priceMode).gross;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{menueGruppe("/auftragsbestaetigungen")}</div>
          <h1>Neue Auftragsbestätigung</h1>
        </div>
      </div>
      <NoticeBanner notice={notice} />
      <form ref={check.form} className="stack" onSubmit={form.submit} noValidate>
        <fieldset className="stack fieldset-plain" disabled={busy}>
          <ConfirmationOrder form={form} />
          {quote && <QuotePositions quote={quote} />}
          {direct && <ConfirmationLines form={form} direct={direct} />}
        </fieldset>
        <div className="actions">
          {quote ? (
            <Link to="/angebote/$id" params={{ id: quote.id }} className="btn">
              Abbrechen
            </Link>
          ) : (
            <Link to="/auftragsbestaetigungen" className="btn">
              Abbrechen
            </Link>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Festschreiben
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={form.confirming}
        title="Auftragsbestätigung festschreiben?"
        confirmLabel="Festschreiben"
        onClose={() => form.setConfirming(false)}
        onConfirm={form.save}
        facts={[
          { label: "Kunde", value: buyer },
          { label: "Brutto", value: formatEuro(total), strong: true },
        ]}
      >
        <p>Haben vergibt eine Bestätigungsnummer und speichert das PDF dauerhaft.</p>
      </ConfirmDialog>
      <NewContactDialog
        rolle="kunde"
        name={form.newName}
        onClose={() => form.setNewName(null)}
        onPickExisting={form.setContactId}
        onSaved={(contact) => {
          form.setNewContact(savedAsChoice(contact));
          form.setContactId(contact.id);
        }}
      />
    </>
  );
}

function ConfirmationOrder({ form }: { form: ConfirmationFormState }) {
  const { quote, direct, check } = form;
  return (
    <section className="card" aria-labelledby="auftrag">
      <h2 id="auftrag">Auftrag</h2>
      {quote ? (
        <p>
          Aus Angebot{" "}
          <Link to="/angebote/$id" params={{ id: quote.id }}>
            {quote.number}
          </Link>{" "}
          für {quote.customer}
        </p>
      ) : (
        <Field label="Kunde" error={check.error("contact")}>
          {(control) => (
            <ContactCombobox
              {...control}
              rolle="kunde"
              contacts={form.allContacts}
              contactId={form.contactId}
              onChoose={form.setContactId}
              onCreate={form.setNewName}
              required
            />
          )}
        </Field>
      )}
      <Field label="Belegdatum" error={check.error("date")}>
        {(control) => (
          <input
            {...control}
            type="date"
            min={MIN_ISSUE_DATE}
            max={MAX_ISSUE_DATE}
            value={form.issueDate}
            onChange={(e) => form.setIssueDate(e.target.value)}
            required
          />
        )}
      </Field>
      {direct && (
        <>
          <div className="form-grid">
            <Field label="Leistung ab (optional)">
              {(control) => <input {...control} type="date" value={form.serviceFrom} onChange={(e) => form.setServiceFrom(e.target.value)} />}
            </Field>
            <Field label="Leistung bis (optional)" error={check.error("serviceTo")}>
              {(control) => <input {...control} type="date" value={form.serviceTo} onChange={(e) => form.setServiceTo(e.target.value)} />}
            </Field>
          </div>
          <Field label="Bestellnummer (optional)">
            {(control) => <input {...control} value={form.orderNumber} onChange={(e) => form.setOrderNumber(e.target.value)} maxLength={100} />}
          </Field>
          {!form.special && (
            <Field label="Einzelpreise">
              {(control) => (
                <select {...control} value={form.priceMode} onChange={(e) => form.setPriceMode(e.target.value === "brutto" ? "brutto" : "netto")}>
                  <option value="netto">Netto</option>
                  <option value="brutto">Brutto</option>
                </select>
              )}
            </Field>
          )}
        </>
      )}
    </section>
  );
}

function QuotePositions({ quote }: { quote: NonNullable<NewConfirmation["quote"]> }) {
  return (
    <section className="card" aria-labelledby="auswahl">
      <h2 id="auswahl">Bestätigte Positionen aus dem Angebot</h2>
      <ul>
        {quote.lines.map((line) => (
          <li key={line.position}>
            {formatQuantity(line.quantity)} {line.unit} · {line.description}
          </li>
        ))}
      </ul>
      <p>
        <strong>{formatEuro(quote.gross)} brutto</strong>
      </p>
    </section>
  );
}

function ConfirmationLines({ form, direct }: { form: ConfirmationFormState; direct: NonNullable<NewConfirmation["direct"]> }) {
  const { lines, parsed, setLines, special, priceMode, contactId } = form;
  const textBlocks = { blocks: direct.textBlocks, contactId: contactId || null };
  const amountLabel = priceMode === "brutto" ? "Brutto" : "Netto";
  return (
    <section className="card" aria-labelledby="auftragspositionen">
      <h2 id="auftragspositionen">Positionen</h2>
      <TextBlockField {...textBlocks} kind="kopf" label="Einleitung (optional)" value={form.intro} onChange={form.setIntro} />
      <div className="line-row head" aria-hidden="true">
        <div className="num">Menge</div>
        <div>Einheit</div>
        <div className="num">Einzelpreis</div>
        <div>USt</div>
        <div className="num">{amountLabel}</div>
        <div />
      </div>
      {lines.map((line, index) => (
        <RecurringLineRow
          key={line.key}
          line={line}
          parsed={parsed[index]!}
          index={index}
          nummer={String(index + 1)}
          griff={null}
          units={direct.units}
          special={special}
          arbeitskosten={false}
          amountLabel={amountLabel}
          descriptionPlaceholder={`Beschreibung Position ${index + 1}`}
          meldung={(field) => form.check.error(positionsSchluessel(line.key, field))}
          removable={lines.length > 1}
          update={(patch) => setLines((prev) => prev.map((current) => (current.key === line.key ? { ...current, ...patch } : current)))}
          remove={() => setLines((prev) => prev.filter((current) => current.key !== line.key))}
        />
      ))}
      {lines.length < 200 && (
        <div className="actions">
          <button type="button" className="btn btn-dashed" onClick={() => setLines((prev) => [...prev, newLine(prev.at(-1))])}>
            <Icon name="plus" size={16} /> Position hinzufügen
          </button>
        </div>
      )}
      <TextBlockField {...textBlocks} kind="fuss" label="Hinweis (optional)" value={form.note} onChange={form.setNote} />
    </section>
  );
}
