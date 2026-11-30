import { formatDecimal, formatEuro, isKapitalgesellschaft } from "@haben/core";
import { BelegUmsatzsteuer } from "../../../components/BelegUmsatzsteuer.tsx";
import { betragszeileAus } from "../../../lib/betragszeile.ts";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { VorsteuerAnteil, privatanteilHinweis, steuerSpalte } from "../../../components/VorsteuerAnteil.tsx";
import { type AmountState, freierSatz, nextRowKey, type Rate, saetze } from "./-beleg-zeile.ts";
import type { DocumentFormState } from "./-beleg-zustand.ts";
import type { Detail } from "./-beleg-vorschau.tsx";

/** Karte „Beträge je Steuersatz“ mit § 13b, Summe, Vorsteueranteil und Privatanteil */
export function Betraege({ f, data }: { f: DocumentFormState; data: Detail }) {
  const {
    fieldsDisabled,
    category,
    privateShare,
    setPrivateShare,
    setVorsteuerAnteil,
    reverseCharge,
    rows,
    setRows,
    splitting,
    setDirty,
    parsed,
    privateShareValue,
    vorsteuerBeleg,
    currencyCode,
    foreign,
    error,
    gross,
    euroRows,
    euroGross,
    looksLikeReverseCharge,
    chooseReverseCharge,
    touch,
    updateRow,
  } = f;
  const neuerSatz = freierSatz(rows, Boolean(reverseCharge));
  return (
    <fieldset className="card" disabled={fieldsDisabled} style={{ margin: 0 }}>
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
        {/* Hat jeder Satz eine Zeile, fehlt der Knopf: Einen weiteren Satz gibt es nicht (DESIGN.md, Gesperrte Knöpfe) */}
        {neuerSatz !== undefined && (
          <button
            type="button"
            className="btn btn-dashed"
            onClick={() => {
              setRows((prev) => [...prev, { ...betragszeileAus(nextRowKey(), neuerSatz, 0, 0, true, false), vorsteuerAnteil: "" }]);
              setDirty(true);
            }}
          >
            + Steuersatz
          </button>
        )}
        {/* Ohne den Knopf bleibt die Summe rechts */}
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
                      ({euroRows.map((e) => `${e.taxRate / 100} %: ${formatDecimal(e.net)} + ${formatDecimal(e.tax)}`).join(" · ")})
                    </span>
                  )}
                </>
              ) : (
                <span className="muted">in Euro erst mit Kurs</span>
              )}
            </div>
          )}
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Gutschriften mit Minus eingeben.
      </p>
      <VorsteuerAnteil
        {...vorsteuerBeleg}
        privateShare={privateShareValue}
        asset={category === "anlage"}
        importVat={category === "einfuhrumsatzsteuer"}
        onChange={touch(setVorsteuerAnteil)}
        onRateChange={(key, value) => updateRow(key, { vorsteuerAnteil: value })}
        rows={rows.map((row, index) => ({
          key: row.key,
          taxRate: row.taxRate,
          vorsteuerAnteil: row.vorsteuerAnteil,
          net: foreign ? (euroRows?.[index]?.net ?? null) : parsed[index]!.net,
          tax: foreign ? (euroRows?.[index]?.tax ?? null) : parsed[index]!.tax,
        }))}
      />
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

/** Eine Betragszeile: Satz, Netto, Steuer, Brutto und Entfernen */
function AmountRow({ f, row, index }: { f: DocumentFormState; row: AmountState; index: number }) {
  const { reverseCharge, rows, setRows, setDirty, vorsteuerBeleg, currencyCode, foreign, error, updateRow } = f;
  return (
    <div className={reverseCharge ? "amount-row" : "amount-row with-gross"}>
      <Field label="Satz" error={error(`satz-${row.key}`)}>
        {(control) => (
          <select {...control} value={row.taxRate} onChange={(e) => updateRow(row.key, { taxRate: Number(e.target.value) as Rate })}>
            {saetze(Boolean(reverseCharge)).map((satz) => (
              <option key={satz} value={satz}>
                {satz / 100} %
              </option>
            ))}
          </select>
        )}
      </Field>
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
