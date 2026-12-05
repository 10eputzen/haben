import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { errorMessage } from "../lib/format.ts";
import { getMailDraft, sendDocumentMail } from "../server/functions/invoice-mail.ts";
import { useSubmitCheck } from "../lib/use-submit-check.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { Field } from "./Field.tsx";
import { Select } from "./Select.tsx";

type Draft = Awaited<ReturnType<typeof getMailDraft>>;

/** Zusätzliche Anhänge zur Auswahl gibt es bei Rechnung (#272) und Angebot (#415) */
function extraAttachmentsOf(draft: Draft): { id: string; filename: string }[] {
  return "extraAttachments" in draft ? (draft.extraAttachments as { id: string; filename: string }[]) : [];
}

/**
 * Formular zum Versand einer Rechnung, Mahnung oder eines Angebots per E-Mail. Empfänger, Betreff und Text kommen aus der
 * Vorlage und lassen sich vor dem Senden ändern. Gibt es mehrere Vorlagen für Art und Sprache (#2501), wählt man darunter.
 */
export function SendMailForm({ kind, id, onDone }: { kind: "rechnung" | "mahnung" | "angebot"; id: string; onDone: (message: string) => void }) {
  const load = useServerFn(getMailDraft);
  const send = useServerFn(sendDocumentMail);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [copyToMe, setCopyToMe] = useState(true);
  /** Ausgewählte Zusatzanhänge; vorbelegt sind alle */
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    load({ data: { kind, id } })
      .then((d) => {
        if (!active) return;
        setDraft(d);
        setTo(d.to);
        setSubject(d.subject);
        setBody(d.body);
        setAttachmentIds(extraAttachmentsOf(d).map((a) => a.id));
      })
      .catch((e: unknown) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [load, kind, id]);

  const {
    form,
    error: fehler,
    check,
  } = useSubmitCheck({
    to: to.trim() === "" ? "Trag die E-Mail-Adresse ein." : null,
    subject: subject.trim() === "" ? "Trag einen Betreff ein." : null,
    body: body.trim() === "" ? "Trag den Text der E-Mail ein." : null,
  });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!check()) return;
    setBusy(true);
    setError(null);
    try {
      const mail = { to, subject, body, copyToMe };
      const result = await send({ data: kind === "mahnung" ? { kind, id, mail } : { kind, id, mail: { ...mail, attachmentIds } } });
      if (result.ok) onDone(`An ${to} gesendet.`);
      else setError(`Nicht gesendet: ${result.error}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!draft) {
    return error ? (
      <div className="banner banner-danger" role="alert">
        {error}
      </div>
    ) : (
      <p className="small muted" style={{ margin: 0 }}>
        Lädt …
      </p>
    );
  }
  if (!draft.configured) {
    return (
      <p className="small" style={{ margin: 0 }}>
        Für den Versand fehlt noch der E-Mail-Zugang:{" "}
        <Link to="/einstellungen" search={{ bereich: "email" }}>
          Einstellungen › E-Mail
        </Link>
        .
      </p>
    );
  }

  return (
    <form
      ref={form}
      className="stack"
      style={{ gap: 10 }}
      onSubmit={onSubmit}
      noValidate
      aria-label={`${{ rechnung: "Rechnung", mahnung: "Mahnung", angebot: "Angebot" }[kind]} per E-Mail senden`}
    >
      <Field label="An" error={fehler("to")}>
        {(control) => <input {...control} value={to} onChange={(e) => setTo(e.target.value)} placeholder="kunde@example.com" required />}
      </Field>
      {!draft.to && (
        <p className="small muted" style={{ margin: "-6px 0 0" }}>
          Beim Kunden ist keine E-Mail-Adresse hinterlegt; im Kontakt eintragen, dann ist sie beim nächsten Mal vorbelegt.
        </p>
      )}
      <TemplateChoice choices={draft.templates} subject={subject} body={body} setSubject={setSubject} setBody={setBody} />
      <Field label="Betreff" error={fehler("subject")}>
        {(control) => <input {...control} value={subject} onChange={(e) => setSubject(e.target.value)} required />}
      </Field>
      <Field label="Text" error={fehler("body")}>
        {(control) => <textarea {...control} value={body} onChange={(e) => setBody(e.target.value)} rows={8} required />}
      </Field>
      {draft.signature && (
        <div className="small muted" style={{ overflowWrap: "anywhere" }}>
          <p style={{ margin: 0 }}>Darunter hängt Haben die Pflichtangaben der Gesellschaft an (§ 35a GmbHG):</p>
          <p style={{ margin: "4px 0 0", whiteSpace: "pre-line" }}>{draft.signature}</p>
        </div>
      )}
      <p className="small muted" style={{ margin: 0, overflowWrap: "anywhere" }}>
        Anhang: {draft.attachments.join(", ")}
      </p>
      {extraAttachmentsOf(draft).length > 0 && (
        <fieldset className="stack" style={{ gap: 8, border: 0, margin: 0, padding: 0 }}>
          <legend className="small" style={{ padding: 0, marginBottom: 4 }}>
            Zusätzliche Anhänge mitsenden
          </legend>
          {extraAttachmentsOf(draft).map((a) => (
            <label key={a.id} className="checkbox" style={{ overflowWrap: "anywhere" }}>
              <input
                type="checkbox"
                checked={attachmentIds.includes(a.id)}
                onChange={(e) => setAttachmentIds((ids) => (e.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id)))}
              />
              {a.filename}
            </label>
          ))}
        </fieldset>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={copyToMe} onChange={(e) => setCopyToMe(e.target.checked)} />
        Blindkopie an mich
      </label>
      {error && (
        <div className="banner banner-danger" role="alert" style={{ overflowWrap: "anywhere" }}>
          {error}
        </div>
      )}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Sendet …" : "Jetzt senden"}
        </button>
      </div>
    </form>
  );
}

type Choice = Draft["templates"][number];
const STANDARD = "standard";

/**
 * Auswahl der Vorlage (#2501), nur bei mehr als einer für Art und Sprache. Ein Wechsel setzt Betreff und Text neu; sind sie
 * schon geändert, fragt sie vorher, denn die Änderungen gingen verloren.
 */
function TemplateChoice({
  choices,
  subject,
  body,
  setSubject,
  setBody,
}: {
  choices: Choice[];
  subject: string;
  body: string;
  setSubject: (text: string) => void;
  setBody: (text: string) => void;
}) {
  const [chosenId, setChosenId] = useState(STANDARD);
  const [pending, setPending] = useState<string | null>(null);
  if (choices.length < 2) return null;
  const find = (id: string) => choices.find((c) => (c.id ?? STANDARD) === id);
  const apply = (id: string) => {
    const choice = find(id);
    if (!choice) return;
    setChosenId(id);
    setSubject(choice.subject);
    setBody(choice.body);
  };
  const chosen = find(chosenId);
  const choose = (id: string) => (chosen && (subject !== chosen.subject || body !== chosen.body) ? setPending(id) : apply(id));
  return (
    <>
      <Field label="Vorlage">
        {(control) => <Select {...control} value={chosenId} options={choices.map((c) => ({ value: c.id ?? STANDARD, label: c.name }))} onChange={choose} />}
      </Field>
      <ConfirmDialog
        open={pending !== null}
        title="Betreff und Text ersetzen?"
        confirmLabel="Ersetzen"
        danger
        onConfirm={() => {
          if (pending !== null) apply(pending);
          setPending(null);
        }}
        onClose={() => setPending(null)}
      >
        <p>Du hast Betreff oder Text geändert. Mit der anderen Vorlage gehen diese Änderungen verloren.</p>
      </ConfirmDialog>
    </>
  );
}
