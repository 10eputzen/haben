import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { defaultRow, listKey, type SearchResult } from "../lib/combobox.ts";
import { FieldEnd, fieldEndStyle } from "./FieldEnd.tsx";
import {
  actionsId,
  type OptionAction,
  type OptionItem,
  type OptionGroup,
  type OptionRenderState,
  OptionList,
  optionId,
  scrollRowIntoList,
} from "./OptionList.tsx";

export interface ComboboxOption {
  key: string;
  label: string;
  /** Zweite Zeile, etwa Nummer und Ort */
  meta?: string;
  selected?: boolean;
}

/**
 * Eingabefeld mit Trefferliste nach dem WAI-ARIA-Muster „Editable Combobox With List Autocomplete“
 * (https://www.w3.org/WAI/ARIA/apg/patterns/combobox/): Der Fokus bleibt im Feld, aria-activedescendant zeigt den
 * Eintrag. Pfeile bewegen, Enter übernimmt, Escape schließt.
 *
 * Aktionen wie „Neuen Kunden anlegen“ stehen in der Fußzeile, nicht unter den Treffern: Pfeil runter vom letzten Treffer
 * (oder Pfeil hoch vom ersten) erreicht sie, Enter oder Klick lösen sie aus, Tab nie. Pos1, Ende und Bild auf/ab bleiben
 * beim Feld und bewegen die Einfügemarke.
 *
 * Ein Klick zeigt die Liste. Zwei Arten: Ohne freeText ist es eine Auswahl, der erste Treffer einer Suche ist aktiv. Mit freeText
 * bleibt der getippte Text gültig; ein Eintrag zählt nur, wenn er gewählt wird. Tab übernimmt nur mit commitOnTab: wo die
 * Auswahl ein Feld füllt, nicht wo sie etwas auslöst wie eine neue Position.
 *
 * Gesucht wird nur bei offener Liste (search), denn der Editor rendert bei jedem Tastendruck alle Positionen neu.
 */
export function Combobox<T>({
  id,
  label,
  value,
  onInput,
  search,
  describe,
  onPick,
  actions = [],
  renderLabel,
  noHits = "Keine Treffer",
  chunk,
  freeText = false,
  commitOnTab = false,
  placeholder,
  disabled = false,
  required = false,
  "aria-describedby": describedBy,
  "aria-invalid": invalid = false,
  className = "",
  onBlur,
  onKeyDown: afterKey,
  icons = [],
  inputMode,
}: {
  id?: string;
  /** Zugänglicher Name, wenn kein <label htmlFor> zum Feld gehört */
  label?: string;
  value: string;
  onInput: (text: string) => void;
  search: () => SearchResult<T>;
  describe: (item: T) => ComboboxOption;
  onPick: (item: T) => void;
  /** Aktionen in der Fußzeile, etwa etwas Neues anlegen */
  actions?: readonly OptionAction[];
  /** Name eines Treffers selbst zeichnen (OptionList), etwa mit hervorgehobenem Suchtext */
  renderLabel?: (item: OptionItem, state: OptionRenderState) => ReactNode | undefined;
  /** Steht statt der Treffer, wenn keiner passt; null: kein Satz, etwa wenn nichts gesucht ist und die Fußzeile genügt */
  noHits?: string | null;
  /** Zeilen je Stück, wenn die Liste lang sein kann (OptionList) */
  chunk?: number;
  freeText?: boolean;
  commitOnTab?: boolean;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
  className?: string;
  onBlur?: () => void;
  /** Taste, die die Liste nicht selbst verbraucht hat, etwa Enter bei geschlossener Liste, bevor es das Formular abschickt */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** Symbolknöpfe im Feld vor dem Pfeil (`FieldIcon`) */
  icons?: ReactNode[];
  /** Tastatur am Handy, etwa `decimal` für einen Steuersatz */
  inputMode?: "text" | "decimal" | "numeric";
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  /** Mit den Pfeilen gewählte Zeile; null = die Vorgabe. Die Maus zeigt ihre Zeile nur per :hover, sonst rendert jede Zeile das Feld neu */
  const [moved, setMoved] = useState<number | null>(null);
  /** Seit dem Öffnen der Liste getippt */
  const [typed, setTyped] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const clickHandlers = useClickInField(open, freeText, setOpen, setKeyboard);

  const view = listView({ open, search, describe, actions, freeText, typed, value, moved });
  const { result, hits, total, options, visibleActions, rows, selectedRow, active, popup, expanded } = view;
  // Auch die Startzeile beim Öffnen, etwa der gewählte Kontakt weit unten in A bis Z
  useActiveRowInView(listId, open && active >= 0 ? active : null);

  function close() {
    setOpen(false);
    setMoved(null);
    setTyped(false);
  }

  function commit(row: number) {
    close();
    if (row >= options.length) visibleActions[row - options.length]?.run();
    else onPick(hits[row]!);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    setKeyboard(true);
    const step = listKey(event.key, event.altKey, { open, active, rows, actionsFrom: options.length, commitOnTab });
    if (step?.prevent) event.preventDefault();
    if (step?.stop) event.stopPropagation();
    if (step?.action === "open") setOpen(true);
    else if (step?.action === "close") close();
    else if (step?.action === "commit") commit(step.row);
    else if (step?.action === "move") setMoved(step.row);
    if (!event.defaultPrevented) afterKey?.(event);
  }

  return (
    <div className={`combobox${className ? ` ${className}` : ""}`} style={fieldEndStyle(icons)}>
      <input
        id={id}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? [options.length > 0 && listId, visibleActions.length > 0 && actionsId(listId)].filter(Boolean).join(" ") : undefined}
        aria-activedescendant={expanded && active >= 0 ? optionId(listId, active) : undefined}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        onChange={(event) => {
          onInput(event.target.value);
          setMoved(null);
          setTyped(true);
          setKeyboard(true);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        {...clickHandlers}
        onBlur={() => {
          close();
          onBlur?.();
        }}
      />
      <FieldEnd icons={icons} />
      {popup && (
        <ComboboxPopup
          listId={listId}
          options={options}
          selectedRow={selectedRow}
          groups={result.groups}
          actions={visibleActions}
          active={active}
          total={total}
          keyboard={keyboard}
          commit={commit}
          close={close}
          renderLabel={renderLabel}
          // Bei freier Eingabe gilt der getippte Text auch ohne Treffer; die Aktion reicht dann als Angebot
          noHits={freeText && visibleActions.length > 0 ? null : noHits}
          chunk={chunk}
          typedSinceOpen={typed}
        />
      )}
    </div>
  );
}

/** Was die offene Liste zeigt und welche Zeile aktiv ist; geschlossen ohne Suche */
function listView<T>({
  open,
  search,
  describe,
  actions,
  freeText,
  typed,
  value,
  moved,
}: {
  open: boolean;
  search: () => SearchResult<T>;
  describe: (item: T) => ComboboxOption;
  actions: readonly OptionAction[];
  freeText: boolean;
  typed: boolean;
  value: string;
  moved: number | null;
}) {
  const result: SearchResult<T> = open ? search() : { hits: [], total: 0 };
  const options = result.hits.map(describe);
  const visibleActions = open ? actions : [];
  const rows = options.length + visibleActions.length;
  const selectedRow = options.findIndex((option) => option.selected);
  const firstRow = defaultRow({ freeText, typed, text: value, selectedRow, rows: options.length });
  return {
    result,
    hits: result.hits,
    total: result.total,
    options,
    visibleActions,
    rows,
    selectedRow,
    active: Math.min(moved ?? firstRow, rows - 1),
    // Bei freier Eingabe ohne Zeilen (noch kein Artikel im Katalog) gibt es nichts zu zeigen
    popup: open && (rows > 0 || !freeText),
    expanded: open && rows > 0,
  };
}

/**
 * Ein Klick ins Feld öffnet die Liste. Ein Klick auf das Label wird als Klick aufs Feld weitergereicht und soll nur
 * fokussieren, deshalb zählt nur ein Klick, dessen Druck im Feld begann.
 */
function useClickInField(open: boolean, freeText: boolean, setOpen: (isOpen: boolean) => void, setKeyboard: (keyboard: boolean) => void) {
  const pressedInField = useRef(false);
  return {
    onMouseDown: () => {
      pressedInField.current = true;
      // Nur ein Klick, der die Liste öffnet, beginnt ohne Ring; bei offener Liste bleibt die Markierung der Tastatur
      if (!open) setKeyboard(false);
    },
    onClick: (event: MouseEvent<HTMLInputElement>) => {
      const pressed = pressedInField.current;
      pressedInField.current = false;
      if (open || !pressed) return;
      setOpen(true);
      // Im Klick, nicht beim Fokus: Sonst setzt der Browser die Einfügemarke gleich wieder und die Markierung ist weg.
      // Freier Text bleibt unmarkiert, ein Klick dort heißt meist: an dieser Stelle weiterschreiben
      if (!freeText) event.currentTarget.select();
    },
  };
}

/** Die mit den Pfeilen gewählte Zeile in den sichtbaren Teil der Liste rollen; nach dem Zeichnen, denn eine Zeile weiter unten zeichnet die Liste erst, wenn sie aktiv ist */
function useActiveRowInView(listId: string, row: number | null) {
  useEffect(() => {
    if (row !== null) scrollRowIntoList(optionId(listId, row));
  }, [listId, row]);
}

/** Die aufgeklappte Liste: Treffer, wo gewünscht unter Überschriften, Hinweise, die Ansage der Trefferzahl und die Aktionen */
function ComboboxPopup({
  listId,
  options,
  selectedRow,
  groups,
  actions,
  active,
  total,
  keyboard,
  commit,
  close,
  renderLabel,
  noHits,
  chunk,
  typedSinceOpen,
}: {
  listId: string;
  /** Die gezeigten Treffer, höchstens total, außer ein Treffer steht in zwei Gruppen */
  options: ComboboxOption[];
  /** Der gewählte Eintrag; steht er zweimal da (zuletzt verwendet und A bis Z), gilt der erste */
  selectedRow: number;
  groups: SearchResult<unknown>["groups"];
  actions: readonly OptionAction[];
  active: number;
  total: number;
  /** Die Tastatur hat den aktiven Treffer angesteuert (Pfeile, Tippen): Fokusring; nach Klick oder Maus nur die Tönung */
  keyboard: boolean;
  commit: (row: number) => void;
  /** Feld aus dem Bild gerollt: Liste zu, ohne Wahl */
  close: () => void;
  renderLabel: ((item: OptionItem, state: OptionRenderState) => ReactNode | undefined) | undefined;
  /** null: ohne Treffer kein Satz */
  noHits: string | null;
  chunk: number | undefined;
  /** Seit dem Öffnen getippt; erst dann sagt der Screenreader die Zahl der Treffer an */
  typedSinceOpen: boolean;
}) {
  const items: OptionItem[] = options.map((option, row) => ({
    key: option.key,
    label: option.label,
    meta: option.meta,
    selected: row === selectedRow,
  }));
  return (
    <OptionList
      id={listId}
      label="Treffer"
      groups={toOptionGroups(items, groups)}
      active={active}
      keyboard={keyboard}
      onSelect={commit}
      renderLabel={renderLabel}
      empty={noHits && <p className="combobox-note">{noHits}</p>}
      actions={actions}
      chunk={chunk}
      onOutOfView={close}
      notes={
        <>
          {total > options.length && (
            <p className="combobox-note">
              {count(options.length)} von {count(total)} Treffern. Weiter tippen grenzt die Liste ein.
            </p>
          )}
          <span role="status" className="visually-hidden">
            {typedSinceOpen && `${count(total)} Treffer`}
          </span>
        </>
      }
    />
  );
}

/** Zahl mit Tausenderpunkt: „1.200 Treffer“ */
const count = (value: number) => value.toLocaleString("de-DE");

/** Die Treffer unter den Überschriften aus der Suche; ohne Überschriften eine Gruppe ohne Titel */
function toOptionGroups(items: OptionItem[], groups: SearchResult<unknown>["groups"]): OptionGroup[] {
  if (!groups || groups.length === 0) return [{ key: "hits", items }];
  let from = 0;
  return groups.map((group, index) => {
    const part = items.slice(from, from + group.count);
    from += group.count;
    return { key: `g${index}`, title: group.title, items: part };
  });
}
