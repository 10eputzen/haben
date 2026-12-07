import { amountError, formatEuro, parseEuro } from "@haben/core";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type FormEvent, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { Field } from "../../components/Field.tsx";
import { FormDialog } from "../../components/FormDialog.tsx";
import { errorMessage, formatDate, formatDateTime } from "../../lib/format.ts";
import { fundstelleSetzenFn, umsatzEintragenFn, umsatzStornierenFn } from "../../server/functions/bank-von-hand.ts";
import { today } from "../../server/today.ts";
import type { Detail } from "./-bank-daten.ts";
import type { VonHandAktion } from "./-bank-kartenleiste.tsx";

/*
 * Umsätze von Hand (#1867): der Dialog „Umsatz eintragen“ für ein Bankkonto ohne Abruf und ohne externe Quelle, und am
 * gewählten Umsatz die Herkunft, die Fundstelle auf dem Kontoauszug und das Storno.
 */

/** Dialog „Umsatz eintragen“; nach dem Eintragen ist der neue Umsatz gewählt */
/** „Umsatz eintragen“ an Konten ohne Abruf und ohne externe Quelle (#1867): Aktion für Kontokarte und Menü, dazu der Dialog */
export function useVonHand(konten: readonly { id: string; name: string }[], vonHandKonten: readonly string[]) {
  const [eintragenFuer, setEintragenFuer] = useState<string | null>(null);
  const konto = konten.find((a) => a.id === eintragenFuer);
  const vonHand: VonHandAktion = { konten: new Set(vonHandKonten), eintragen: setEintragenFuer };
  const eintragenDialog = konto ? <UmsatzEintragenDialog konto={konto} onClose={() => setEintragenFuer(null)} /> : null;
  return { vonHand, eintragenDialog };
}

function UmsatzEintragenDialog({ konto, onClose }: { konto: { id: string; name: string }; onClose: () => void }) {
  const router = useRouter();
  const navigate = useNavigate({ from: "/bank" });
  const eintragen = useServerFn(umsatzEintragenFn);
  // Je geöffnetem Dialog eine Kennung: Ein zweiter Klick auf „Eintragen“ legt nichts doppelt an
  const [id] = useState(() => crypto.randomUUID());
  const [richtung, setRichtung] = useState<"eingang" | "ausgang">("ausgang");
  const [fehler, setFehler] = useState<{ betrag?: string; server?: string }>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const betrag = parseEuro(String(form.get("betrag")));
    if (betrag === null || betrag <= 0) return setFehler({ betrag: amountError("den Betrag ohne Vorzeichen", 119_00) });
    setBusy(true);
    setFehler({});
    try {
      const { transactionId } = await eintragen({
        data: {
          id,
          bankAccountId: konto.id,
          bookingDate: String(form.get("datum")),
          amount: richtung === "eingang" ? betrag : -betrag,
          counterpartyName: String(form.get("gegenpartei")),
          purpose: String(form.get("zweck")),
          counterpartyIban: String(form.get("iban")),
          reference: String(form.get("fundstelle")),
        },
      });
      onClose();
      await navigate({ search: (prev) => ({ ...prev, konto: konto.id, filter: "offen", umsatz: transactionId }) });
      await router.invalidate();
    } catch (error) {
      setFehler({ server: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open title={`Umsatz eintragen: ${konto.name}`} onClose={onClose}>
      <form onSubmit={(e) => void onSubmit(e)} aria-label="Umsatz eintragen">
        <p className="small muted" style={{ margin: 0 }}>
          Der Kontoauszug bleibt der Beleg: Bewahre ihn auf, einen elektronischen im Format, in dem die Bank ihn geschickt hat. Einen eingetragenen Umsatz
          änderst du nicht; einen Fehler hebst du mit Stornieren auf.
        </p>
        <fieldset className="choice-group">
          <legend>Richtung</legend>
          <label className="checkbox">
            <input type="radio" name="richtung" checked={richtung === "ausgang"} onChange={() => setRichtung("ausgang")} />
            <span>Ausgang (Geld geht ab)</span>
          </label>
          <label className="checkbox">
            <input type="radio" name="richtung" checked={richtung === "eingang"} onChange={() => setRichtung("eingang")} />
            <span>Eingang (Geld kommt an)</span>
          </label>
        </fieldset>
        <Field label="Buchungstag">{(control) => <input {...control} name="datum" type="date" required max={today()} />}</Field>
        <Field label="Betrag in €" error={fehler.betrag}>
          {(control) => <input {...control} name="betrag" required inputMode="decimal" className="num" autoComplete="off" />}
        </Field>
        <Field label="Gegenpartei">{(control) => <input {...control} name="gegenpartei" required maxLength={200} />}</Field>
        <Field label="Verwendungszweck">{(control) => <input {...control} name="zweck" maxLength={500} />}</Field>
        <Field label="IBAN der Gegenpartei" hint="Optional">
          {(control) => <input {...control} name="iban" className="mono" spellCheck={false} autoCapitalize="off" />}
        </Field>
        <Field label="Fundstelle auf dem Kontoauszug" hint="Optional, etwa „Auszug 3/2027, Blatt 2, Position 5“; lässt sich nachtragen.">
          {(control) => <input {...control} name="fundstelle" maxLength={200} />}
        </Field>
        {fehler.server && (
          <p className="error" role="alert" style={{ margin: 0 }}>
            {fehler.server}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Trage ein …" : "Eintragen"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}

/** Original oder Gegenzeile eines Stornos: Deren Verrechnung lässt sich nicht aufheben */
export const istStorno = (detail: Detail) => Boolean(detail.vonHand && (detail.vonHand.storniert || detail.vonHand.stornoVon));

const betragText = (cents: number) => `${cents < 0 ? "−" : "+"}${formatEuro(Math.abs(cents))}`;

/** Neue Fundstelle; Speichern hängt eine Zeile an, die frühere bleibt im Verlauf */
function FundstelleFormular({
  fundstelle,
  busy,
  onSave,
  onCancel,
}: {
  fundstelle: string;
  busy: boolean;
  onSave: (reference: string) => void;
  onCancel: () => void;
}) {
  return (
    <form
      aria-label="Fundstelle ändern"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(String(new FormData(e.currentTarget).get("fundstelle")));
      }}
    >
      <Field label="Fundstelle auf dem Kontoauszug">
        {(control) => <input {...control} name="fundstelle" defaultValue={fundstelle} maxLength={200} autoFocus />}
      </Field>
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Fundstelle speichern
        </button>
      </div>
    </form>
  );
}

/**
 * Herkunft „von Hand“ am gewählten Umsatz: Fundstelle mit Ändern (eine neue Zeile, die frühere bleibt im Verlauf) und, solange nicht
 * storniert, Stornieren
 */
export function VonHandAngaben({ detail }: { detail: Detail }) {
  const router = useRouter();
  const stornieren = useServerFn(umsatzStornierenFn);
  const fundstelleSetzen = useServerFn(fundstelleSetzenFn);
  const [fragen, setFragen] = useState(false);
  const [aendern, setAendern] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const angaben = detail.vonHand;
  if (!angaben) return null;
  const tx = detail.transaction;

  async function ausfuehren(aktion: () => Promise<unknown>) {
    setBusy(true);
    setFehler(null);
    try {
      await aktion();
      setAendern(false);
      await router.invalidate();
    } catch (error) {
      setFehler(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const herkunft = angaben.stornoVon ? "Storno, von Hand" : angaben.storniert ? "Von Hand eingetragen, storniert" : "Von Hand eingetragen";
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="section-label">Herkunft</div>
      <div className="history-row">
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <span>
            {herkunft} am {formatDateTime(angaben.createdAt)}
          </span>
          {!angaben.stornoVon && (
            <span className="small muted" style={{ overflowWrap: "anywhere" }}>
              Fundstelle: {angaben.reference || "noch nicht eingetragen"}
            </span>
          )}
        </div>
        {!angaben.stornoVon && !angaben.storniert && (
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setFragen(true)} disabled={busy}>
            Stornieren
          </button>
        )}
        {!aendern && !angaben.stornoVon && (
          <button type="button" className="btn btn-sm" onClick={() => setAendern(true)} disabled={busy}>
            Fundstelle ändern
          </button>
        )}
      </div>
      {aendern && (
        <FundstelleFormular
          fundstelle={angaben.reference}
          busy={busy}
          onSave={(reference) => void ausfuehren(() => fundstelleSetzen({ data: { transactionId: tx.id, reference } }))}
          onCancel={() => setAendern(false)}
        />
      )}
      {fehler && (
        <p className="error" role="alert" style={{ margin: 0 }}>
          {fehler}
        </p>
      )}
      <ConfirmDialog
        open={fragen}
        title="Umsatz stornieren?"
        confirmLabel="Stornieren"
        danger
        facts={[
          { label: "Buchungstag", value: formatDate(tx.bookingDate) },
          { label: "Gegenpartei", value: tx.counterpartyName || "–" },
          { label: "Betrag", value: betragText(tx.amount) },
        ]}
        onConfirm={() => void ausfuehren(() => stornieren({ data: { transactionId: tx.id } }))}
        onClose={() => setFragen(false)}
      >
        <p>
          Haben legt eine Gegenzeile am selben Tag an und verrechnet beide; gebucht wird nichts. Der Umsatz bleibt sichtbar, das Storno lässt sich nicht
          zurücknehmen. Danach trägst du den Umsatz richtig neu ein.
        </p>
      </ConfirmDialog>
    </div>
  );
}
