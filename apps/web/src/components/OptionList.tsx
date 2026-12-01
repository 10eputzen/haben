import { type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type ListEvent, type ListState, listStep, type Row } from "../lib/option-list.ts";
import { Icon, type IconName } from "./Icon.tsx";

/** Ein Eintrag der Liste */
export interface OptionItem {
  key: string;
  label: string;
  /** Zweite Zeile, die zum Namen gehört, etwa Nummer und Ort eines Kontakts */
  meta?: ReactNode;
  /** Satz unter der Bezeichnung, vorgelesen als Beschreibung (aria-describedby), nicht als Name */
  description?: ReactNode;
  selected?: boolean;
  /**
   * Gesperrt mit Grund: Der Eintrag bleibt sichtbar und ansteuerbar, der Grund wird vorgelesen. Nur Text, kein Link: Der
   * Fokus bleibt am Feld und Tab schließt die Liste, die Tastatur erreichte einen Link nie
   */
  disabledReason?: ReactNode;
  className?: string;
}

/** Aktion der Fußzeile, etwa „Neuen Kunden anlegen“: keine Option, aber per Pfeiltaste erreichbar und mit Enter auszulösen */
export interface OptionAction {
  key: string;
  label: string;
  /** Pflicht: Das Symbol unterscheidet die Aktion sichtbar von einem Eintrag, etwa `plus` fürs Anlegen */
  icon: IconName;
  run: () => void;
}

/**
 * Hat sich die Maus wirklich bewegt? Safari meldet ein mousemove auch, wenn die Liste unter dem ruhenden Zeiger rollt,
 * etwa per Pfeiltaste; das zählte sonst als Überfahren, der aktive Eintrag spränge zur Zeile unter dem Zeiger.
 */
export const pointerMoved = (event: { movementX: number; movementY: number }) => event.movementX !== 0 || event.movementY !== 0;

/** id der Fußzeile; `aria-controls` des steuernden Felds nennt sie neben der Liste */
export const actionsId = (listId: string) => `${listId}-actions`;

/** Die Zeilen für `listStep`: erst die Optionen, dann die Aktionen der Fußzeile */
export const rowsWithActions = (items: readonly OptionItem[], actions: readonly OptionAction[]): Row[] => [
  ...rowsOf(items),
  ...actions.map((action) => ({ key: action.key, label: action.label, disabled: false, action: true as const })),
];

/** Einträge unter einer Überschrift; ohne `title` stehen sie ohne Gruppe in der Liste */
export interface OptionGroup {
  key: string;
  title?: string;
  items: OptionItem[];
}

/** Was eine eigene Darstellung über den Eintrag erfährt */
export interface OptionRenderState {
  active: boolean;
}

/** id einer Zeile der Liste, für aria-activedescendant */
export const optionId = (listId: string, row: number) => `${listId}-${row}`;

/** Alle Einträge in der Reihenfolge der Liste; Pfeiltasten und `active` zählen über die Gruppen hinweg */
export const allItems = (groups: readonly OptionGroup[]) => groups.flatMap((group) => group.items);

/** Die Einträge, wie die Logik in `lib/option-list.ts` sie braucht */
export const rowsOf = (items: readonly OptionItem[]): Row[] =>
  items.map((item) => ({ key: item.key, label: item.label, disabled: Boolean(item.disabledReason) }));

/**
 * Zustand einer Liste, die ein Knopf oder ein Feld steuert: offen, aktiver Eintrag, Probe und Übernahme
 * (`listStep`). `onPreview` bekommt den Eintrag, auf dem Pfeiltasten oder Maus stehen, und null, wenn wieder der
 * gewählte Wert gilt: nach der Wahl, mit Esc und wenn die Liste ohne Wahl schließt. `keepOpen` lässt die Liste nach
 * der Wahl offen, etwa um mehrere Farben nacheinander anzusehen. `onAction` bekommt die ausgelöste Aktion der Fußzeile.
 */
export function useOptionList({
  rows,
  selected,
  keepOpen = false,
  onSelect,
  onPreview,
  onAction,
}: {
  rows: readonly Row[];
  /** Index des gewählten Eintrags, -1 ohne */
  selected: number;
  keepOpen?: boolean;
  onSelect: (key: string) => void;
  onPreview?: ((key: string | null) => void) | undefined;
  onAction?: ((key: string) => void) | undefined;
}) {
  const [state, setState] = useState<ListState>({ open: false, active: -1 });
  // Mehrere Schritte in einem Ereignis (öffnen, dann springen) sehen so den Stand des vorigen
  const stateRef = useRef(state);
  function step(event: ListEvent) {
    const result = listStep(stateRef.current, event, { rows, selected, keepOpen });
    stateRef.current = result.state;
    setState(result.state);
    if (result.selected !== undefined) onSelect(result.selected);
    if (result.preview !== undefined) onPreview?.(result.preview);
    if (result.triggered !== undefined) onAction?.(result.triggered);
  }
  return { ...state, step };
}

/**
 * Die aufgeklappte Liste, die Combobox und Auswahl teilen: Einträge in Gruppen mit Überschrift, Haken am gewählten,
 * gesperrte mit Grund, Hinweise und eine Fußzeile mit Aktionen. Der Fokus bleibt im steuernden Feld oder Knopf, das
 * `aria-activedescendant` auf `optionId(id, active)` setzt; ein Klick in die Liste nimmt ihm den Fokus nicht.
 *
 * `renderLabel` zeichnet den Namen eines Eintrags selbst, Höhe, Hervorhebung, Haken, Beschreibung und Grund bleiben hier; gibt
 * es `undefined` zurück, gilt die Vorgabe (Bezeichnung und `meta`). Die Aktionen stehen in der Fußzeile, einer eigenen
 * Gruppe „Aktionen“ unter der Liste, keine Optionen: Enter nach einer Suche übernimmt so immer einen Treffer und legt nie
 * etwas an. Sie zählen als Zeilen nach den Optionen (`optionId(id, options + k)`), Pfeiltasten erreichen sie.
 */
export function OptionList({
  id,
  label,
  labelledBy,
  groups,
  active,
  onSelect,
  onHover,
  renderLabel,
  checkmark = false,
  keyboard = false,
  empty,
  notes,
  actions = [],
  className,
}: {
  /** id der Liste; die Zeilen heißen `optionId(id, row)` */
  id: string;
  /** Name der Liste, wenn `labelledBy` fehlt */
  label?: string;
  labelledBy?: string;
  groups: readonly OptionGroup[];
  active: number;
  onSelect: (row: number) => void;
  /** Die Maus bewegt sich über eine Zeile; ohne zeigt nur :hover die Zeile */
  onHover?: (row: number) => void;
  renderLabel?: (item: OptionItem, state: OptionRenderState) => ReactNode | undefined;
  /** Haken am gewählten Eintrag */
  checkmark?: boolean;
  /** Steht statt der Liste, wenn sie leer ist */
  empty?: ReactNode;
  /** Unter der Liste, etwa „50 von 120 Treffern“ */
  notes?: ReactNode;
  actions?: readonly OptionAction[];
  /** Die Tastatur hat den aktiven Eintrag angesteuert: Er trägt dann den Fokusring, mit der Maus nur die Tönung */
  keyboard?: boolean;
  className?: string;
}) {
  let row = 0;
  const renderItem = (item: OptionItem) => {
    const index = row++;
    return (
      <OptionRow
        key={item.key}
        rowId={optionId(id, index)}
        item={item}
        active={index === active}
        checkmark={checkmark}
        renderLabel={renderLabel}
        onSelect={() => onSelect(index)}
        onHover={onHover && index !== active ? () => onHover(index) : undefined}
      />
    );
  };
  const isEmpty = groups.every((group) => group.items.length === 0);
  const { ref, position } = usePosition();
  return (
    // Ein Klick in die Liste nimmt dem Feld nicht den Fokus, sonst schlösse sie vor dem Klick
    <div
      ref={ref}
      className={["combobox-popup", position?.above && "above", checkmark && "option-list-with-check", keyboard && "option-list-keyboard", className]
        .filter(Boolean)
        .join(" ")}
      style={position ? { maxHeight: position.maxHeight } : undefined}
      onMouseDown={(event) => event.preventDefault()}
    >
      {isEmpty ? (
        empty
      ) : (
        <div id={id} role="listbox" aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}>
          {groups.map((group) =>
            group.title ? (
              <div key={group.key} role="group" aria-labelledby={`${id}-${group.key}`} className="option-list-group">
                <div id={`${id}-${group.key}`} role="presentation" className="option-list-title">
                  {group.title}
                </div>
                {group.items.map(renderItem)}
              </div>
            ) : (
              group.items.map(renderItem)
            ),
          )}
        </div>
      )}
      {notes}
      <OptionActions id={id} actions={actions} first={allItems(groups).length} active={active} onSelect={onSelect} onHover={onHover} />
    </div>
  );
}

/**
 * Eine Zeile der Liste. Ohne Beschreibung und Grund ist sie selbst die Option, ihr Text der Name (so in der Combobox).
 * Mit Beschreibung oder Grund ist die Option nur die Bezeichnung; Beschreibung und Grund stehen daneben in der Zeile
 * (`role="none"`) und gehören per aria-describedby dazu. So ist der sichtbare Text der Option ihr ganzer Name (WCAG
 * 2.5.3, axe label-content-name-mismatch), und nichts aus Beschreibung oder Grund steckt in der Option (axe nested-interactive).
 */
export function OptionRow({
  rowId,
  item,
  active,
  checkmark,
  renderLabel,
  onSelect,
  onHover,
}: {
  rowId: string;
  item: OptionItem;
  active: boolean;
  checkmark: boolean;
  renderLabel: ((item: OptionItem, state: OptionRenderState) => ReactNode | undefined) | undefined;
  onSelect: () => void;
  onHover: (() => void) | undefined;
}) {
  const ids = { description: `${rowId}-description`, reason: `${rowId}-reason` };
  const separate = item.description != null || item.disabledReason != null;
  const custom = renderLabel?.(item, { active });
  const name =
    custom !== undefined ? (
      custom
    ) : (
      <>
        <span>{item.label}</span>
        {item.meta != null && <span className="combobox-meta">{item.meta}</span>}
      </>
    );
  const option = {
    id: rowId,
    role: "option",
    tabIndex: -1,
    // APG: aria-selected trägt der Eintrag, auf dem man steht; den übernommenen Wert zeigen Haken und Fettdruck (selected)
    "aria-selected": active,
    "aria-disabled": item.disabledReason != null ? true : undefined,
    "aria-describedby": [item.description != null && ids.description, item.disabledReason != null && ids.reason].filter(Boolean).join(" ") || undefined,
  } as const;
  const row = {
    className: ["combobox-option", active && "active", item.selected && "selected", item.disabledReason != null && "disabled", item.className]
      .filter(Boolean)
      .join(" "),
    onClick: onSelect,
    onMouseMove: onHover && ((event: MouseEvent) => pointerMoved(event) && onHover()),
  };
  const checkIcon = checkmark && item.selected && (
    <span className="option-list-check">
      <Icon name="check" size={16} />
    </span>
  );
  if (!separate) {
    return (
      <div {...option} {...row}>
        {name}
        {checkIcon}
      </div>
    );
  }
  return (
    <div role="none" {...row}>
      <div {...option} className="option-list-name">
        {name}
      </div>
      {item.description != null && (
        <span id={ids.description} className="option-list-description">
          {item.description}
        </span>
      )}
      {item.disabledReason != null && (
        // Eigene Zeile mit Symbol davor, damit der graue Grund nicht wie ein Teil der Beschreibung wirkt
        <span id={ids.reason} className="option-list-reason">
          <span className="option-list-reason-icon">
            <Icon name="info" size={14} />
          </span>
          <span>
            {/* Der Screenreader liest den Grund so als Hinweis, nicht nahtlos hinter der Beschreibung; ein aria-label am
                Symbol käme nicht in jedem Browser in die Beschreibung aus aria-describedby */}
            <span className="visually-hidden">Hinweis: </span>
            {item.disabledReason}
          </span>
        </span>
      )}
      {checkIcon}
    </div>
  );
}

/** Unter diese Höhe wird die Liste nicht gekürzt, auch wenn sie dann über den Rand reicht */
const MIN_HEIGHT = 160;

type Position = { above: boolean; maxHeight: number };

/**
 * Sichtbarer Bereich: das Fenster ohne Seitenkopf und Aktionsleiste (`scroll-padding` an `html`, styles.css), enger, wo ein
 * Vorfahr rollt und die Liste abschneidet, etwa die Spalte Gestaltung der Vorschau. Dialoge mit eigener Lage: #2222
 */
function visibleArea(field: HTMLElement) {
  const html = getComputedStyle(document.documentElement);
  const area = { top: Number.parseFloat(html.scrollPaddingTop) || 0, bottom: window.innerHeight - (Number.parseFloat(html.scrollPaddingBottom) || 0) };
  for (let ancestor = field.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
    const edge = /auto|scroll/.test(getComputedStyle(ancestor).overflowY) ? ancestor.getBoundingClientRect() : null;
    if (edge) Object.assign(area, { top: Math.max(area.top, edge.top), bottom: Math.min(area.bottom, edge.bottom) });
  }
  return area;
}

/** Wohin die Liste aufklappt: unter das Feld, solange dort Platz ist, sonst nach oben, wenn dort mehr ist; die Höhe endet am Rand des sichtbaren Bereichs */
function measurePosition(popup: HTMLElement, field: HTMLElement, maxAllowed: number): Position {
  const area = visibleArea(field);
  const rect = field.getBoundingClientRect();
  const below = area.bottom - rect.bottom - 4;
  const above = rect.top - area.top - 4;
  const upward = Math.min(popup.scrollHeight, maxAllowed) > below && above > below;
  return { above: upward, maxHeight: Math.min(maxAllowed, Math.max(Math.floor(upward ? above : below), MIN_HEIGHT)) };
}

/** Die Lage der offenen Liste, neu gemessen, wenn die Seite rollt oder das Fenster die Größe ändert */
function usePosition() {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  useLayoutEffect(() => {
    const popup = ref.current;
    const field = popup?.parentElement;
    if (!popup || !field) return;
    const measure = () => {
      // Die Obergrenze aus dem CSS (etwa 70dvh) ändert sich mit dem Fenster, beim Drehen des Handys: ohne die gemessene
      // Höhe am Element lesen, gleich danach steht sie wieder dort, ohne dass der Browser dazwischen zeichnet
      const measured = popup.style.maxHeight;
      popup.style.maxHeight = "";
      const maxAllowed = Number.parseFloat(getComputedStyle(popup).maxHeight) || Number.POSITIVE_INFINITY;
      popup.style.maxHeight = measured;
      const next = measurePosition(popup, field, maxAllowed);
      setPosition((prev) => (prev?.above === next.above && prev.maxHeight === next.maxHeight ? prev : next));
    };
    measure();
    // Rollt die Liste selbst, bleibt die Lage; nur Rollen um sie herum verschiebt das Feld
    const onScroll = (event: Event) => {
      if (!popup.contains(event.target as Node)) measure();
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, []);
  return { ref, position };
}

/** Die Fußzeile mit den Aktionen; die Zeilen zählen nach den Optionen weiter */
function OptionActions({
  id,
  actions,
  first,
  active,
  onSelect,
  onHover,
}: {
  id: string;
  actions: readonly OptionAction[];
  first: number;
  active: number;
  onSelect: (row: number) => void;
  onHover: ((row: number) => void) | undefined;
}) {
  if (actions.length === 0) return null;
  return (
    <div id={actionsId(id)} role="group" aria-label="Aktionen" className="option-list-footer">
      {actions.map((action, k) => {
        const index = first + k;
        return (
          // Den Fokus behält das Feld (aria-activedescendant); per Maus bleibt es ein Knopf
          <button
            key={action.key}
            id={optionId(id, index)}
            type="button"
            tabIndex={-1}
            className={index === active ? "combobox-option option-list-action active" : "combobox-option option-list-action"}
            onClick={() => onSelect(index)}
            onMouseMove={onHover && index !== active ? (event) => pointerMoved(event) && onHover(index) : undefined}
          >
            <Icon name={action.icon} size={16} />
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}
