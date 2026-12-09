import { germanDay, MONTHS } from "@haben/core";
import { type InputHTMLAttributes, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { addMonths, formatDateInput, initialDay, keyStep, monthWeeks, outsideBounds, parseDateInput, parseIso } from "../lib/date-input.ts";
import { useTopLayer } from "../lib/use-top-layer.ts";
import { FieldEnd, FieldIcon, fieldEndStyle } from "./FieldEnd.tsx";
import { Icon } from "./Icon.tsx";
import { fieldNameOf, OptionSheet, useSheet } from "./OptionSheet.tsx";

type FeldEigenschaften = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "defaultValue" | "type" | "min" | "max"> & {
  /** Geordnetes Datum (JJJJ-MM-TT); ohne die Eigenschaft ist das Feld unkontrolliert (defaultValue) */
  value?: string;
  defaultValue?: string;
  /** Der neue Wert; nach dem Leeren "" */
  onChange?: (wert: string) => void;
  /** Grenzen als JJJJ-MM-TT: Tage davor bzw. danach sind im Kalender gesperrt; prüfen muss das Formular (`datumFehler`) */
  min?: string;
  max?: string;
};

const tagesName = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const WOCHENTAGE = [
  ["Mo", "Montag"],
  ["Di", "Dienstag"],
  ["Mi", "Mittwoch"],
  ["Do", "Donnerstag"],
  ["Fr", "Freitag"],
  ["Sa", "Samstag"],
  ["So", "Sonntag"],
] as const;

/** „Dienstag, 3. November 2026“: Name eines Tags im Kalender, enthält die sichtbare Zahl (WCAG 2.5.3) */
function nameDesTags(tag: string): string {
  const datum = parseIso(tag);
  if (!datum) return tag;
  const d = new Date(0);
  d.setUTCFullYear(datum.year, datum.month - 1, datum.day);
  return tagesName.format(d);
}

/**
 * Eingabefeld für ein Datum (JJJJ-MM-TT), als Kind von `Field` oder mit eigenem `aria-label`, im Aussehen von Haben statt
 * `<input type="date">`: Das zeigt jeder Browser anders, in der Sprache des Systems, und Chrome unter Android hält rechts
 * Platz für einen Pfeil frei, den `appearance: none` nur ausblendet, sodass ein schmales Feld das Datum abschneidet.
 *
 * Ein Textfeld mit TT.MM.JJJJ („3.11.2026“ und „03112026“ gehen auch), rechts darin der Knopf „Kalender öffnen“ nach
 * WAI-ARIA APG „Date Picker Dialog“: am Desktop ein Popover am Feld (`useTopLayer` wie die Auswahllisten), am Handy ein
 * Blatt von unten (`OptionSheet`). Gilt ein getippter Text als Datum, übernimmt das Feld ihn sofort; beim Verlassen zeigt
 * es wieder den Wert, ein unlesbarer Text fällt weg. Mit `name` geht der Wert in einem versteckten Feld mit dem Formular.
 *
 * Solange ein Wert steht, zeigt es ein × zum Leeren (#2472). Pflicht-, gesperrte und schreibgeschützte Felder bleiben
 * ohne das ×.
 */
export function DatumFeld({
  value,
  defaultValue,
  onChange,
  required,
  disabled,
  readOnly,
  name,
  min,
  max,
  style,
  placeholder = "TT.MM.JJJJ",
  ...feld
}: FeldEigenschaften) {
  const eingabeRef = useRef<HTMLInputElement>(null);
  const tagRef = useRef<HTMLButtonElement>(null);
  const wurzelRef = useRef<HTMLDivElement>(null);
  /** Stand eines unkontrollierten Felds, bis dahin zählt defaultValue */
  const [stand, setStand] = useState<string | null>(null);
  const [offen, setOffen] = useState(false);
  const blatt = useSheet();
  const kalenderId = useId();
  const kontrolliert = value !== undefined;
  const wert = kontrolliert ? value : (stand ?? defaultValue ?? "");
  const leerbar = !required && !disabled && !readOnly;
  const icons: ReactNode[] = leerbar && wert ? [<FieldIcon key="leeren" label="Datum leeren" icon="close" onClick={leeren} />] : [];
  // Liest das Dokument: nur bei offenem Kalender, nie auf dem Server
  const kalenderName = offen ? fieldNameOf(feld.id, feld["aria-label"]) || "Datum" : "";

  useBeimZuruecksetzen(eingabeRef, () => setStand(null));
  useSchliesstDaneben(wurzelRef, offen && !blatt, () => setOffen(false));

  function setze(neu: string) {
    setStand(neu);
    onChange?.(neu);
  }

  function leeren() {
    setze("");
    eingabeRef.current?.focus();
  }

  function schliessen(fokusZurueck: boolean) {
    setOffen(false);
    if (fokusZurueck) eingabeRef.current?.focus();
  }

  const kalender = (
    <Kalender
      wert={wert}
      min={min}
      max={max}
      tagRef={tagRef}
      waehle={(tag) => {
        setze(tag);
        schliessen(true);
      }}
    />
  );

  return (
    <div
      ref={wurzelRef}
      className="datumfeld"
      // Platz für × und Kalender: --field-icons zählt beide
      style={{ ...fieldEndStyle([...icons, "kalender"]), ...style }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !offen) return;
        // Esc schließt nur den Kalender, nicht den Dialog, in dem das Feld steht. Im Blatt schließt es über dessen
        // cancel-Ereignis, das preventDefault verhindern würde
        event.stopPropagation();
        if (blatt) return;
        event.preventDefault();
        schliessen(true);
      }}
      onBlur={(event) => {
        // Tab aus dem Kalender hinaus schließt ihn wie die Monatsauswahl
        const ziel = event.relatedTarget as Node | null;
        if (offen && !blatt && ziel && !wurzelRef.current?.contains(ziel)) setOffen(false);
      }}
    >
      {name && <input type="hidden" name={name} value={wert} />}
      <DatumText
        {...feld}
        eingabeRef={eingabeRef}
        wert={wert}
        setze={setze}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        oeffnen={() => setOffen(true)}
      />
      <FieldEnd
        icons={[
          ...icons,
          <button
            key="kalender"
            type="button"
            className="field-icon datumfeld-kalender"
            aria-label="Kalender öffnen"
            aria-haspopup="dialog"
            aria-expanded={offen}
            aria-controls={offen ? kalenderId : undefined}
            disabled={disabled || readOnly}
            onClick={() => setOffen(!offen)}
          >
            <Icon name="calendar" size={16} />
          </button>,
        ]}
      />
      {offen &&
        (blatt ? (
          <OptionSheet id={kalenderId} title={kalenderName} initialFocus={tagRef} returnFocus={eingabeRef} onClose={() => setOffen(false)}>
            <div className="option-sheet-content">{kalender}</div>
          </OptionSheet>
        ) : (
          <KalenderPopover id={kalenderId} label={`${kalenderName} wählen`} schliessen={() => setOffen(false)}>
            {kalender}
          </KalenderPopover>
        ))}
    </div>
  );
}

/** form.reset() setzt das Feld zurück, ohne ein Ereignis am Feld auszulösen: Dann zählt wieder defaultValue */
function useBeimZuruecksetzen(eingabeRef: RefObject<HTMLInputElement | null>, zuruecksetzen: () => void) {
  const aufruf = useRef(zuruecksetzen);
  aufruf.current = zuruecksetzen;
  useEffect(() => {
    const formular = eingabeRef.current?.form;
    const beimReset = () => aufruf.current();
    formular?.addEventListener("reset", beimReset);
    return () => formular?.removeEventListener("reset", beimReset);
  }, [eingabeRef]);
}

/** Ein Klick daneben schließt den Kalender am Desktop; das Blatt schließt mit einem Tipp auf die Abdunklung selbst */
function useSchliesstDaneben(wurzelRef: RefObject<HTMLElement | null>, aktiv: boolean, schliessen: () => void) {
  const aufruf = useRef(schliessen);
  aufruf.current = schliessen;
  useEffect(() => {
    if (!aktiv) return;
    const beimZeigen = (event: PointerEvent) => {
      if (!wurzelRef.current?.contains(event.target as Node)) aufruf.current();
    };
    document.addEventListener("pointerdown", beimZeigen);
    return () => document.removeEventListener("pointerdown", beimZeigen);
  }, [aktiv, wurzelRef]);
}

/**
 * Das Textfeld: zeigt den Wert als TT.MM.JJJJ, solange nicht getippt wird. Gilt der getippte Text als Datum, übernimmt es
 * ihn sofort; beim Verlassen zeigt es wieder den Wert, ein unlesbarer Text fällt weg. Alt+Pfeil runter öffnet den Kalender
 */
function DatumText({
  eingabeRef,
  wert,
  setze,
  oeffnen,
  ...feld
}: InputHTMLAttributes<HTMLInputElement> & {
  eingabeRef: RefObject<HTMLInputElement | null>;
  wert: string;
  setze: (wert: string) => void;
  oeffnen: () => void;
}) {
  /** Getippter Text, solange das Feld ihn hat */
  const [entwurf, setEntwurf] = useState<string | null>(null);
  return (
    <input
      {...feld}
      ref={eingabeRef}
      type="text"
      // Ziffern mit Trennzeichen; am Handy ohne Buchstaben
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={entwurf ?? formatDateInput(wert)}
      onChange={(event) => {
        const text = event.target.value;
        setEntwurf(text);
        const gelesen = parseDateInput(text);
        if (gelesen !== null && gelesen !== wert) setze(gelesen);
      }}
      onBlur={() => setEntwurf(null)}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && event.altKey && !feld.disabled && !feld.readOnly) {
          event.preventDefault();
          oeffnen();
        }
      }}
    />
  );
}

/** Der Kalender am Desktop: Popover in der obersten Ebene am Feld; ist das Feld aus dem Bild gerollt, schließt er */
function KalenderPopover({ id, label, schliessen, children }: { id: string; label: string; schliessen: () => void; children: ReactNode }) {
  const ref = useTopLayer(schliessen);
  return (
    <div ref={ref} id={id} popover="manual" role="dialog" aria-label={label} className="combobox-popup datumfeld-popup">
      {children}
    </div>
  );
}

/**
 * Monat mit Wechsel und Tagesraster (Montag zuerst). Der Fokus steht auf einem Tag (wandernder `tabIndex`): dem gewählten,
 * sonst heute, in die Grenzen gerückt. Tasten nach `keyStep`; Enter und Leertaste wählen über den Knopf selbst.
 */
function Kalender({
  wert,
  min,
  max,
  tagRef,
  waehle,
}: {
  wert: string;
  min?: string;
  max?: string;
  tagRef: RefObject<HTMLButtonElement | null>;
  waehle: (tag: string) => void;
}) {
  const heute = germanDay(new Date());
  const [fokus, setFokus] = useState(() => initialDay(wert, heute, min, max));
  // Nur nach einer Taste im Raster wandert der Fokus mit; der Monatswechsel per Knopf lässt ihn auf dem Knopf
  const fokusFolgt = useRef(false);
  const titelId = useId();
  const { year, month } = parseIso(fokus) ?? { year: 0, month: 1 };
  const monatsErster = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;

  useEffect(() => {
    tagRef.current?.focus({ preventScroll: true });
  }, [tagRef]);

  useEffect(() => {
    if (!fokusFolgt.current) return;
    fokusFolgt.current = false;
    tagRef.current?.focus({ preventScroll: true });
  });

  function blaettern(schritt: number) {
    const neu = addMonths(fokus, schritt);
    setFokus(min && neu < min ? min : max && neu > max ? max : neu);
  }

  return (
    <div className="datumfeld-kalender-inhalt">
      <div className="month-picker-header">
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-sm"
          aria-label="Vorheriger Monat"
          disabled={Boolean(min && monatsErster <= min)}
          onClick={() => blaettern(-1)}
        >
          <Icon name="chevron-left" size={16} />
        </button>
        <span id={titelId} className="month-picker-year" aria-live="polite">
          {MONTHS[month - 1]} {year}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-sm"
          aria-label="Nächster Monat"
          disabled={Boolean(max && addMonths(monatsErster, 1) > max)}
          onClick={() => blaettern(1)}
        >
          <Icon name="chevron-right" size={16} />
        </button>
      </div>
      <table className="datumfeld-raster" aria-labelledby={titelId}>
        <thead>
          <tr>
            {WOCHENTAGE.map(([kurz, lang]) => (
              <th key={kurz} scope="col" abbr={lang}>
                {kurz}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          onKeyDown={(event) => {
            const neu = keyStep(fokus, event.key, event.shiftKey, min, max);
            if (neu === null) return;
            event.preventDefault();
            fokusFolgt.current = true;
            setFokus(neu);
          }}
        >
          {monthWeeks(year, month).map((woche) => (
            <tr key={woche.find(Boolean)}>
              {woche.map((tag, stelle) =>
                tag === null ? (
                  <td key={stelle} />
                ) : (
                  <td key={tag}>
                    <button
                      ref={tag === fokus ? tagRef : undefined}
                      type="button"
                      className="datumfeld-tag"
                      tabIndex={tag === fokus ? 0 : -1}
                      aria-label={nameDesTags(tag)}
                      aria-pressed={tag === wert}
                      aria-current={tag === heute ? "date" : undefined}
                      disabled={outsideBounds(tag, min, max)}
                      onClick={() => waehle(tag)}
                    >
                      {Number(tag.slice(-2))}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
