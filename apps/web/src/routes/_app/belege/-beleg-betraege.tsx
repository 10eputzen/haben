import { type RefObject, useRef } from "react";
import { flushSync } from "react-dom";
import { averageRateLabel, formatDecimal, formatEuro, formatTaxRate, isKapitalgesellschaft, isCustomRate } from "@haben/core";
import { BelegUmsatzsteuer } from "../../../components/BelegUmsatzsteuer.tsx";
import { betragszeileAus } from "../../../lib/betragszeile.ts";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { TaxRateField } from "../../../components/TaxRateField.tsx";
import { pendingRates, averageRateConfirmed, taxRateDate, taxRateFieldError } from "../../../lib/tax-rate-field.ts";
import { VorsteuerAnteil, privatanteilHinweis, steuerSpalte, zeilenAnteil } from "../../../components/VorsteuerAnteil.tsx";
import { type AmountState, freierSatz, nextRowKey } from "./-beleg-zeile.ts";
import type { DocumentFormState } from "./-beleg-zustand.ts";
import type { Detail } from "./-beleg-vorschau.tsx";

/** Karte „Beträge je Steuersatz“ mit § 13b, Summe, Vorsteueranteil und Privatanteil */
export function Betraege({ f, data }: { f: DocumentFormState; data: Detail }) {
  const {
    fieldsDisabled,
    category,
    privateShare,
    setPrivateShare,
    reverseCharge,
    rows,
    splitting,
    vorsteuerBeleg,
    error,
    looksLikeReverseCharge,
    chooseReverseCharge,
    touch,
  } = f;
  const card = useRef<HTMLFieldSetElement>(null);
  return (
    <fieldset ref={card} className="card" disabled={fieldsDisabled} style={{ margin: 0 }}>
      <legend style={{ fontWeight: 600, fontSize: 16, padding: 0, marginBottom: 4 }}>Beträge je Steuersatz</legend>
      <BelegUmsatzsteuer value={reverseCharge} onChange={chooseReverseCharge} looksLikeReverseCharge={looksLikeReverseCharge} />
      {rows.map((row, index) => (
        <AmountRow key={row.key} f={f} row={row} index={index} />
      ))}
      {reverseCharge && (
        <p id="self-assessed-tax-hint" className="small">
          Haben berechnet die Steuer automatisch aus Netto und Satz. Änderungen am Netto oder am Satz aktualisieren den schreibgeschützten Steuerbetrag.
        </p>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <AddRateButton f={f} card={card} />
        <AmountTotal f={f} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Gutschriften mit Minus eingeben.
      </p>
      <AverageRateConfirmation f={f} issueText={data.issues.find((issue) => issue.feld === "averageTaxRateApplies")?.text} />
      <InputTaxPreview f={f} />
      {/* Privatanteil nur im Einzelunternehmen; in GmbH und UG wäre er Arbeitslohn oder verdeckte Gewinnausschüttung */}
      {category !== "anlage" && !splitting && !isKapitalgesellschaft(data.rechtsform) && (
        <Field label="Privatanteil in %" hint={privatanteilHinweis(vorsteuerBeleg, rows)} error={error("privatanteil")} style={{ maxWidth: 220 }}>
          {(control) => (
            <input {...control} inputMode="numeric" value={privateShare} placeholder="0" onChange={(e) => touch(setPrivateShare)(e.target.value)} />
          )}
        </Field>
      )}
    </fieldset>
  );
}

/** „+ Steuersatz“ bzw. „+ Eigener Satz“ unter den Betragszeilen */
function AddRateButton({ f, card }: { f: DocumentFormState; card: RefObject<HTMLFieldSetElement | null> }) {
  const { rows, setRows, setDirty, reverseCharge, foreign } = f;
  const neuerSatz = freierSatz(rows, { reverseCharge: Boolean(reverseCharge), foreign, date: taxRateDate(f) });
  return (
    <>
      {/* Hat jede Vorgabe eine Zeile und kann kein eigener Satz mehr dazu, fehlt der Knopf (DESIGN.md, Gesperrte Knöpfe).
        Die Zeile für einen eigenen Satz beginnt beim Regelsatz; der Fokus springt in ihr Satzfeld, getippt wird der Satz */}
      {neuerSatz !== undefined && (
        <button
          type="button"
          className="btn btn-dashed"
          onClick={() => {
            flushSync(() => setRows((prev) => [...prev, { ...betragszeileAus(nextRowKey(), neuerSatz.rate, 0, 0, true, false), vorsteuerAnteil: "" }]));
            setDirty(true);
            if (!neuerSatz.custom) return;
            const field = lastRowRateField(card.current);
            field?.focus();
            field?.select();
          }}
        >
          {neuerSatz.custom ? "+ Eigener Satz" : "+ Steuersatz"}
        </button>
      )}
    </>
  );
}

/** Summe des Belegs rechts neben dem Knopf, bei Fremdwährung mit dem Betrag in Euro */
function AmountTotal({ f }: { f: DocumentFormState }) {
  const { reverseCharge, gross, foreign, currencyCode, euroRows, euroGross } = f;
  // Ohne den Knopf bleibt die Summe rechts
  return (
    <div style={{ textAlign: "right", marginLeft: "auto" }}>
      <span className="muted small">{reverseCharge ? "Zu zahlen (netto) " : "Gesamt "}</span>
      <span className="amount" style={{ fontWeight: 600 }}>
        {gross === null ? "–" : foreign ? `${formatDecimal(gross)} ${currencyCode}` : formatEuro(gross)}
      </span>
      {foreign && (
        <div className="small" aria-live="polite">
          {euroRows ? (
            <>
              in Euro{" "}
              <span className="amount" style={{ fontWeight: 600 }}>
                {formatEuro(euroGross!)}
              </span>
              {euroRows.length > 0 && (
                <span className="muted">
                  {" "}
                  ({euroRows.map((e) => `${formatTaxRate(e.taxRate)}: ${formatDecimal(e.net)} + ${formatDecimal(e.tax)}`).join(" · ")})
                </span>
              )}
            </>
          ) : (
            <span className="muted">in Euro erst mit Kurs</span>
          )}
        </div>
      )}
    </div>
  );
}

/** Vorschau der Vorsteuer mit Anteil je Satz; die Vorsteuer unbestätigter eigener Sätze steht als „Noch nicht abziehbar“ */
function InputTaxPreview({ f }: { f: DocumentFormState }) {
  const { vorsteuerBeleg, privateShareValue, category, touch, setVorsteuerAnteil, updateRow, rows, foreign, euroRows, parsed } = f;
  return (
    <VorsteuerAnteil
      {...vorsteuerBeleg}
      privateShare={privateShareValue}
      asset={category === "anlage"}
      importVat={category === "einfuhrumsatzsteuer"}
      onChange={touch(setVorsteuerAnteil)}
      onRateChange={(key, value) => updateRow(key, { vorsteuerAnteil: value })}
      pending={pendingRates({
        booked: f.locked,
        confirmed: isConfirmed(f),
        reverseCharge: Boolean(f.reverseCharge),
        date: taxRateDate(f),
        rows: rows.map((row) => ({ taxRate: row.taxRate, deductible: zeilenAnteil(f.vorsteuerBeleg, row.vorsteuerAnteil) > 0 })),
      })}
      rows={rows.map((row, index) => ({
        key: row.key,
        taxRate: row.taxRate,
        vorsteuerAnteil: row.vorsteuerAnteil,
        net: foreign ? (euroRows?.[index]?.net ?? null) : parsed[index]!.net,
        tax: foreign ? (euroRows?.[index]?.tax ?? null) : parsed[index]!.tax,
      }))}
    />
  );
}

/** Satzfeld der letzten Betragszeile, für den Fokus nach „+ Eigener Satz“ */
function lastRowRateField(card: HTMLElement | null): HTMLInputElement | undefined {
  const rateInputs = card?.querySelectorAll<HTMLInputElement>(".amount-row .tax-rate-field input");
  return rateInputs?.[rateInputs.length - 1];
}

/** Gilt der Haken § 24 dem eigenen Satz, der jetzt im Beleg steht? */
const isConfirmed = (f: DocumentFormState) =>
  averageRateConfirmed(
    f.confirmedRate,
    f.rows.map((row) => row.taxRate),
    taxRateDate(f),
  );

/**
 * Braucht die Zeile die Bestätigung § 24? Eigener Satz, kein § 13b und etwas abziehbar; an einem gebuchten Beleg nur, wenn er
 * bestätigt gebucht ist (das Kästchen steht dann gesperrt mit Haken), nicht an einem vor dem Update gebuchten (pendingRates)
 */
const needsConfirmation = (f: DocumentFormState, row: AmountState) =>
  isCustomRate(row.taxRate, taxRateDate(f)) && !f.reverseCharge && zeilenAnteil(f.vorsteuerBeleg, row.vorsteuerAnteil) > 0 && (!f.locked || isConfirmed(f));

/**
 * Bestätigung zum eigenen Satz (#696): Nur der Durchschnittssatz eines Land- oder Forstwirts (§ 24 UStG) ist Vorsteuer.
 * Erscheint, sobald ein eigener Satz gewählt ist und von ihm etwas abziehbar wäre; ohne Abzug (Kleinunternehmer) ist die
 * Steuer ohnehin Aufwand. Ein Satz über 25 % ist ungültig: Das Kästchen ist dann rot und gesperrt.
 */
function AverageRateConfirmation({ f, issueText }: { f: DocumentFormState; issueText: string | undefined }) {
  const { rows, setConfirmedRate, touch } = f;
  const averageTaxRateApplies = isConfirmed(f);
  const custom = rows.find((row) => isCustomRate(row.taxRate, taxRateDate(f)));
  if (!custom || !needsConfirmation(f, custom)) return null;
  const invalid = taxRateFieldError(custom.taxRate);
  const message = invalid ?? (averageTaxRateApplies ? undefined : issueText);
  return (
    <div className="checkbox-hinted">
      <label className="checkbox">
        <input
          type="checkbox"
          name="averageTaxRateApplies"
          checked={averageTaxRateApplies && !invalid}
          disabled={Boolean(invalid)}
          aria-describedby={message ? "durchschnittssatz-fehler durchschnittssatz-hinweis" : "durchschnittssatz-hinweis"}
          aria-invalid={message ? true : undefined}
          onChange={(e) => touch(setConfirmedRate)(e.target.checked ? custom.taxRate : null)}
        />
        {averageRateLabel(custom.taxRate)}
      </label>
      {/* Über 25 % der Grund der Sperre, sonst der Hinweis „Vor dem Buchen“ vom letzten Speichern, solange das Kästchen leer ist */}
      {message && (
        <span id="durchschnittssatz-fehler" className="field-error">
          {message}
        </span>
      )}
      <span id="durchschnittssatz-hinweis" className="field-hint">
        Ohne Haken bucht Haben den Beleg nicht. Ausländische Umsatzsteuer, etwa 20 % aus Österreich, ist keine Vorsteuer: dort 0 % wählen und die Steuer im
        Aufwand lassen.
      </span>
    </div>
  );
}

/** Eine Betragszeile: Satz, Netto, Steuer, Brutto und Entfernen */
function AmountRow({ f, row, index }: { f: DocumentFormState; row: AmountState; index: number }) {
  const { reverseCharge, rows, setRows, setDirty, vorsteuerBeleg, currencyCode, foreign, error, updateRow } = f;
  return (
    <div className={reverseCharge ? "amount-row" : "amount-row with-gross"}>
      {/* Eigener Satz nur in Euro, ohne § 13b oder Erwerb und höchstens einer je Beleg (#696); sonst bleibt es bei den
          Vorgaben. Das Feld verweist auf die Bestätigung § 24 weiter unten */}
      <TaxRateField
        label="Satz"
        value={row.taxRate}
        date={taxRateDate(f)}
        onChange={(taxRate) => updateRow(row.key, { taxRate })}
        error={error(`satz-${row.key}`)}
        withoutZero={Boolean(reverseCharge)}
        allowCustom={!reverseCharge && !foreign && !rows.some((r) => r.key !== row.key && isCustomRate(r.taxRate, taxRateDate(f)))}
        describedBy={needsConfirmation(f, row) ? "durchschnittssatz-hinweis" : undefined}
      />
      <Field label={foreign ? `Netto ${currencyCode}` : "Netto"} error={error(`netto-${row.key}`)}>
        {(control) => (
          <input
            {...control}
            className="amount"
            inputMode="decimal"
            value={row.net}
            placeholder="0,00"
            onChange={(e) => updateRow(row.key, { net: e.target.value })}
          />
        )}
      </Field>
      <Field
        label={
          <>
            {steuerSpalte(reverseCharge, vorsteuerBeleg, [row])}
            {foreign ? ` ${currencyCode}` : ""}
            {reverseCharge ? " (automatisch)" : ""}
          </>
        }
        describedBy={reverseCharge ? "self-assessed-tax-hint" : undefined}
        error={error(`steuer-${row.key}`)}
      >
        {(control) => (
          <input
            {...control}
            className="amount"
            inputMode="decimal"
            value={row.tax}
            placeholder="0,00"
            readOnly={Boolean(reverseCharge)}
            onChange={(e) => updateRow(row.key, { tax: e.target.value, taxTouched: true })}
          />
        )}
      </Field>
      {/* Brutto laut Beleg (#917): Eingabe rechnet Netto und Vorsteuer vor; bei § 13b gezahlt wird netto, also kein Brutto */}
      {!reverseCharge && (
        <Field label={foreign ? `Brutto ${currencyCode}` : "Brutto"} error={error(`brutto-${row.key}`)}>
          {(control) => (
            <input
              {...control}
              className="amount"
              inputMode="decimal"
              value={row.gross}
              placeholder="0,00"
              onChange={(e) => updateRow(row.key, { gross: e.target.value })}
            />
          )}
        </Field>
      )}
      {rows.length > 1 ? (
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-danger"
          aria-label={`Zeile ${index + 1} entfernen`}
          onClick={() => {
            setRows((prev) => prev.filter((r) => r.key !== row.key));
            setDirty(true);
          }}
        >
          <Icon name="close" size={16} />
        </button>
      ) : (
        // Die einzige Zeile lässt sich nicht entfernen; die leere Zelle hält die Spalte des Knopfs, sonst rückt Netto auf
        // schmalen Fenstern neben den Satz (.amount-row > .btn-icon in styles.css)
        <span className="btn-icon" aria-hidden="true" />
      )}
    </div>
  );
}
