import {
  formatDecimal,
  formatEuro,
  formatQuantity,
  groupedQuoteLineNumbers,
  ITEM_NUMBER_MAX,
  LINE_DETAIL_MAX,
  lineAmount,
  parseEuro,
  parseQuantity,
  RECURRING_PLACEHOLDERS,
  lineSubtotals,
} from "@haben/core";
import type { ReactNode } from "react";
import { positionsSchluessel } from "../lib/editor-lines.ts";
import { unitOptions } from "../lib/units.ts";
import { ArbeitskostenField, LineArbeitskosten, useArbeitskostenSchalter } from "./ArbeitskostenField.tsx";
import { FormattedTextarea } from "./FormattedTextarea.tsx";
import { Icon } from "./Icon.tsx";
import { KostenstelleWahl, type KostenstellenWahlwert } from "./KostenstelleWahl.tsx";
import { LineAmount, LineCell } from "./LineCell.tsx";
import { aloneInBundle, GroupedNumberingField, LineHiddenPrice, lineLayoutActions, type LineLayoutState } from "./LineLayout.tsx";
import { PositionsNummer } from "./AngebotsPositionen.tsx";
import { MoreActionsMenu } from "./MoreActionsMenu.tsx";
import { type PositionsMeldung, PositionsMeldungen, zellenAttribute } from "./PositionsFehler.tsx";
import { PositionsZeilen } from "./PositionsZeilen.tsx";

/* Positionen einer Vorlage für wiederkehrende Rechnungen (RecurringForm.tsx) */

export type Rate = 1900 | 700 | 0;

export type RecurringLine = {
  description: string;
  detail: string;
  itemNumber?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxRate: Rate;
  kost1Id?: string | null;
  kost2Id?: string | null;
  /** § 35a EStG (#712); fehlt bei Vorlagen von vor dem Feld */
  arbeitskosten?: boolean;
  /** Überschrift, Zwischensumme und ausgeblendeter Preis auf dem Blatt (#2084); fehlen bei Vorlagen von vor den Feldern */
  heading?: string;
  subtotalAfter?: boolean;
  hidePrice?: boolean;
};

export interface LineState extends LineLayoutState {
  key: number;
  description: string;
  /** Mehrzeilige Beschreibung unter der Bezeichnung */
  detail: string;
  /** Artikelnummer (BT-155), geht in jede Rechnung aus der Vorlage */
  itemNumber: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  taxRate: Rate;
  kost1Id: string | null;
  kost2Id: string | null;
  /** Arbeits-, Maschinen- und Fahrtkosten (§ 35a EStG), geht in jede Rechnung aus der Vorlage */
  arbeitskosten: boolean;
}

let nextKey = 1;

export const lineState = (line: RecurringLine): LineState => ({
  key: nextKey++,
  description: line.description,
  detail: line.detail,
  itemNumber: line.itemNumber ?? "",
  quantity: formatQuantity(line.quantity),
  unit: line.unit,
  unitPrice: line.unitPrice ? formatDecimal(line.unitPrice) : "",
  taxRate: line.taxRate,
  kost1Id: line.kost1Id ?? null,
  kost2Id: line.kost2Id ?? null,
  arbeitskosten: line.arbeitskosten ?? false,
  heading: line.heading ? line.heading : null,
  subtotalAfter: line.subtotalAfter ?? false,
  hidePrice: line.hidePrice ?? false,
});

/** Neue Position mit Einheit und Steuersatz der letzten */
export const newLine = (last: LineState | undefined): LineState => ({
  key: nextKey++,
  description: "",
  detail: "",
  itemNumber: "",
  quantity: "1",
  unit: last?.unit ?? "Psch.",
  unitPrice: "",
  taxRate: last?.taxRate ?? 1900,
  kost1Id: null,
  kost2Id: null,
  arbeitskosten: false,
  heading: null,
  subtotalAfter: false,
  hidePrice: false,
});

export type ParsedLine = RecurringLine & {
  itemNumber: string;
  arbeitskosten: boolean;
  heading: string;
  subtotalAfter: boolean;
  hidePrice: boolean;
  valid: boolean;
};

/** Position mit gelesenen Zahlen; ohne Steuerausweis (special) immer 0 % */
export function parseLine(line: LineState, special: boolean): ParsedLine {
  const quantity = parseQuantity(line.quantity);
  const unitPrice = parseEuro(line.unitPrice);
  return {
    description: line.description.trim(),
    detail: line.detail.trim(),
    itemNumber: line.itemNumber.trim(),
    quantity: quantity ?? 0,
    unit: line.unit,
    unitPrice: unitPrice ?? 0,
    taxRate: special ? (0 as Rate) : line.taxRate,
    kost1Id: line.kost1Id,
    kost2Id: line.kost2Id,
    arbeitskosten: line.arbeitskosten,
    heading: line.heading?.trim() ?? "",
    subtotalAfter: line.subtotalAfter,
    hidePrice: line.hidePrice,
    valid: quantity !== null && quantity > 0 && unitPrice !== null && line.description.trim() !== "",
  };
}

type RowProps = {
  line: LineState;
  parsed: ParsedLine;
  index: number;
  /** Nummer wie auf dem Blatt, gegliedert 2.1 (#2259) */
  nummer: string;
  special: boolean;
  amountLabel: string;
  units: readonly string[];
  kostenstellen: readonly KostenstellenWahlwert[];
  /** Fehler je Feld der Position aus der Prüfung beim Speichern */
  meldung: PositionsMeldung;
  /** Ohne weitere Position fehlt „Entfernen“, eine Vorlage braucht eine (DESIGN.md, Gesperrte Knöpfe) */
  removable: boolean;
  /** Griff zum Verschieben vorn in der Zeile (#358); null, solange es nur eine Position gibt */
  griff: ReactNode;
  /** Auswahl „Material oder Arbeit“ zeigen (§ 35a EStG) */
  arbeitskosten: boolean;
  /** In der E-Rechnung allein in ihrer Pauschale (#2084) */
  alone?: boolean;
  update: (patch: Partial<LineState>) => void;
  remove: () => void;
};

function LineTitle({
  line,
  nummer,
  update,
  arbeitskosten,
  meldung,
  griff,
}: Pick<RowProps, "line" | "nummer" | "update" | "arbeitskosten" | "meldung" | "griff">) {
  const klassen = ["line-title", "with-nummer", arbeitskosten && "with-kind", griff && "with-griff"].filter(Boolean).join(" ");
  return (
    <div className={klassen}>
      {griff}
      <PositionsNummer nummer={nummer} />
      <input
        className="line-item"
        placeholder="Art.-Nr."
        aria-label={`Artikelnummer Position ${nummer} (optional)`}
        value={line.itemNumber}
        maxLength={ITEM_NUMBER_MAX}
        autoComplete="off"
        onChange={(e) => update({ itemNumber: e.target.value })}
      />
      <input
        className="line-desc"
        placeholder={`Beschreibung Position ${nummer}, z. B. Wartung {monat} {jahr}`}
        aria-label={`Beschreibung Position ${nummer}`}
        value={line.description}
        onChange={(e) => update({ description: e.target.value })}
        {...zellenAttribute(meldung, line.key, "beschreibung")}
      />
      {arbeitskosten && <LineArbeitskosten nummer={nummer} value={line.arbeitskosten} onChange={(value) => update({ arbeitskosten: value })} />}
    </div>
  );
}

function LineNumbers({ line, nummer, special, units, update, meldung }: Pick<RowProps, "line" | "nummer" | "special" | "units" | "update" | "meldung">) {
  return (
    <>
      <LineCell label="Menge">
        <input
          className="num"
          inputMode="decimal"
          aria-label={`Menge Position ${nummer}`}
          value={line.quantity}
          onChange={(e) => update({ quantity: e.target.value })}
          {...zellenAttribute(meldung, line.key, "menge")}
        />
      </LineCell>
      <LineCell label="Einheit">
        {/* biome-ignore lint/plugin: Zeile einer Positionstabelle: Spaltenkopf und aria-label benennen die Zelle, ein Feldname je Zelle gäbe jeder Zeile eine Hülle `.field` */}
        <select aria-label={`Einheit Position ${nummer}`} value={line.unit} onChange={(e) => update({ unit: e.target.value })}>
          {unitOptions(units, line.unit).map((unit) => (
            <option key={unit}>{unit}</option>
          ))}
        </select>
      </LineCell>
      <LineCell label="Einzelpreis">
        <input
          className="num"
          inputMode="decimal"
          aria-label={`Einzelpreis Position ${nummer} in Euro`}
          value={line.unitPrice}
          placeholder="0,00"
          onChange={(e) => update({ unitPrice: e.target.value })}
          {...zellenAttribute(meldung, line.key, "einzelpreis")}
        />
      </LineCell>
      <LineCell label="USt">
        {/* biome-ignore lint/plugin: Zeile einer Positionstabelle: Spaltenkopf und aria-label benennen die Zelle, ein Feldname je Zelle gäbe jeder Zeile eine Hülle `.field` */}
        <select
          aria-label={`Steuersatz Position ${nummer}`}
          value={special ? 0 : line.taxRate}
          disabled={special}
          onChange={(e) => update({ taxRate: Number(e.target.value) as Rate })}
        >
          <option value={1900}>19 %</option>
          <option value={700}>7 %</option>
          <option value={0}>0 %</option>
        </select>
      </LineCell>
    </>
  );
}

export function RecurringLineRow(props: RowProps) {
  const { line, parsed: p, nummer, amountLabel, meldung, removable, alone, update, remove } = props;
  return (
    <div className="line-row">
      <LineTitle {...props} />
      <FormattedTextarea
        className="line-detail"
        rows={line.detail ? Math.min(6, line.detail.split("\n").length) : 1}
        placeholder="Text zur Position (optional, mehrzeilig)"
        aria-label={`Text zu Position ${nummer} (optional)`}
        value={line.detail}
        maxLength={LINE_DETAIL_MAX}
        onChange={(e) => update({ detail: e.target.value })}
      />
      <LineNumbers {...props} />
      <LineAmount label={amountLabel}>{p.valid ? formatEuro(lineAmount(p.quantity, p.unitPrice)) : "–"}</LineAmount>
      <div className="line-actions">
        {removable && (
          <button type="button" className="btn btn-ghost btn-icon btn-danger" aria-label={`Position ${nummer} entfernen`} onClick={remove}>
            <Icon name="close" size={16} />
          </button>
        )}
        <MoreActionsMenu label={`Mehr zu Position ${nummer}`} items={lineLayoutActions(line, update)} ghost />
      </div>
      <RecurringLineKostenstellen {...props} />
      {line.hidePrice && <LineHiddenPrice quote={false} alone={alone ?? false} />}
      <PositionsMeldungen meldung={meldung} lineKey={line.key} />
    </div>
  );
}

function RecurringLineKostenstellen({ line, nummer, kostenstellen, update }: Pick<RowProps, "line" | "nummer" | "kostenstellen" | "update">) {
  if (!kostenstellen.some(({ id, archivedAt }) => !archivedAt || id === line.kost1Id || id === line.kost2Id)) return null;
  return (
    <div className="line-kostenstellen">
      <KostenstelleWahl
        kostenstellen={kostenstellen}
        label={`KOST1 · Position ${nummer}`}
        value={line.kost1Id ?? ""}
        onChange={(id) => update({ kost1Id: id || null })}
      />
      <KostenstelleWahl
        kostenstellen={kostenstellen}
        dimension="kost2"
        label={`KOST2 · Position ${nummer}`}
        value={line.kost2Id ?? ""}
        onChange={(id) => update({ kost2Id: id || null })}
      />
    </div>
  );
}

export function RecurringPositions(props: {
  lines: LineState[];
  setLines: (update: (prev: LineState[]) => LineState[]) => void;
  parsed: ParsedLine[];
  special: boolean;
  amountLabel: string;
  units: readonly string[];
  kostenstellen: readonly KostenstellenWahlwert[];
  error: (key: string) => string | undefined;
  /** Einleitung über den Positionen */
  kopf: ReactNode;
  /** Hinweis und Eigentumsvorbehalt unter den Positionen */
  fuss: ReactNode;
  /** Gegliedert nummeriert (#2259) */
  grouped: boolean;
  setGrouped: (on: boolean) => void;
}) {
  const { lines, setLines } = props;
  const updateLine = (key: number, patch: Partial<LineState>) => setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  // § 35a EStG (#712), dieselbe Regel wie im Rechnungseditor
  const [arbeitskosten, setArbeitskosten] = useArbeitskostenSchalter(lines, setLines);
  // Zwischensummen wie auf dem Blatt (#2084); eine unvollständige Position macht ihre Summe unbestimmt (NaN, angezeigt als „–“)
  const subtotals = lineSubtotals(props.parsed, (p) => (p.valid ? lineAmount(p.quantity, p.unitPrice) : Number.NaN), undefined, props.grouped);
  const alone = aloneInBundle(props.parsed);
  const nummern = groupedQuoteLineNumbers(lines, props.grouped);
  return (
    <section className="card" aria-labelledby="recurring-lines">
      <h2 id="recurring-lines">Positionen</h2>
      {props.kopf}
      <div className="line-row head" aria-hidden="true">
        <div className="num">Menge</div>
        <div>Einheit</div>
        <div className="num">Einzelpreis</div>
        <div>USt</div>
        <div className="num">{props.amountLabel}</div>
        <div />
      </div>
      <PositionsZeilen
        lines={lines}
        setLines={setLines}
        nummern={nummern}
        grouped={props.grouped}
        subtotals={subtotals}
        updateHeading={(key, heading) => updateLine(key, { heading })}
        renderLine={(line, index, griff) => (
          <RecurringLineRow
            key={line.key}
            line={line}
            parsed={props.parsed[index]!}
            index={index}
            nummer={nummern[index]!}
            special={props.special}
            amountLabel={props.amountLabel}
            units={props.units}
            kostenstellen={props.kostenstellen}
            meldung={(feld) => props.error(positionsSchluessel(line.key, feld))}
            removable={lines.length > 1}
            griff={griff}
            arbeitskosten={arbeitskosten}
            alone={alone.has(index)}
            update={(patch) => updateLine(line.key, patch)}
            remove={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
          />
        )}
      />
      <div className="actions">
        <button type="button" className="btn btn-dashed" onClick={() => setLines((prev) => [...prev, newLine(prev.at(-1))])}>
          <Icon name="plus" size={16} /> Position hinzufügen
        </button>
      </div>
      <GroupedNumberingField lines={lines} checked={props.grouped} onChange={props.setGrouped} />
      {props.fuss}
      <ArbeitskostenField checked={arbeitskosten} onChange={setArbeitskosten} />
      <p className="small muted" style={{ margin: 0 }}>
        Platzhalter in Einleitung, Überschrift, Beschreibung, Text zur Position und Hinweis:{" "}
        {Object.entries(RECURRING_PLACEHOLDERS)
          .map(([key, label]) => `${key} (${label})`)
          .join(", ")}
        . Sie beziehen sich auf den Leistungszeitraum, ohne Leistungszeitraum auf das Rechnungsdatum.
      </p>
    </section>
  );
}
