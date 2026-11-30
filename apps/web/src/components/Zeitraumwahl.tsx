import { MONTHS } from "@haben/core";
import { Link, type RegisteredRouter, type ValidateLinkOptions } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Field } from "./Field.tsx";
import { Icon } from "./Icon.tsx";

/** Ziel eines Pfeils mit seinem Namen für Screenreader und Tooltip, etwa „Vorjahr 2025“ */
export type Schritt<TRouter extends RegisteredRouter = RegisteredRouter, TOptions = unknown> = {
  label: string;
  link: ValidateLinkOptions<TRouter, TOptions>;
};

export interface ZeitraumwahlProps<TRouter extends RegisteredRouter = RegisteredRouter, TZurueck = unknown, TVor = unknown> {
  /** Name der Gruppe, etwa „Jahr wählen“ */
  label: string;
  /** null am Ende der gültigen Jahre: Der Pfeil fehlt, sein Platz bleibt */
  zurueck: Schritt<TRouter, TZurueck> | null;
  vor: Schritt<TRouter, TVor> | null;
  /** Die Auswahllisten, `JahrAuswahl` und im Journal davor `MonatAuswahl` */
  children: ReactNode;
}

/**
 * Jahr oder Zeitraum, für den die ganze Seite gilt, rechts im Seitenkopf (DESIGN.md › Seitenkopf, #2112): Auswahlliste,
 * links und rechts davon Pfeile zum Blättern. Die Pfeile sind Links, damit Zurück, Neu laden und ein neuer Tab denselben
 * Stand zeigen; die Auswahl legt wie sie einen Schritt im Verlauf an.
 */
export function Zeitraumwahl<TRouter extends RegisteredRouter, TZurueck, TVor>(props: ZeitraumwahlProps<TRouter, TZurueck, TVor>): ReactNode;
export function Zeitraumwahl({ label, zurueck, vor, children }: ZeitraumwahlProps): ReactNode {
  return (
    <nav className="zeitraum-wahl" aria-label={label}>
      <Pfeil schritt={zurueck} icon="chevron-left" />
      {children}
      <Pfeil schritt={vor} icon="chevron-right" />
    </nav>
  );
}

function Pfeil({ schritt, icon }: { schritt: Schritt | null; icon: "chevron-left" | "chevron-right" }) {
  // Ohne Ziel fehlt der Pfeil; der leere Platz hält die Auswahl an ihrer Stelle, sonst spränge sie beim Blättern
  if (!schritt) return <span className="zeitraum-wahl-leer" aria-hidden="true" />;
  return (
    <Link {...schritt.link} className="btn btn-ghost btn-icon" aria-label={schritt.label} title={schritt.label}>
      <Icon name={icon} size={16} />
    </Link>
  );
}

/** Auswahl des Jahres; jahre enthält das gezeigte. Der Feldname bleibt für Screenreader, zu sehen ist er im Titel der Seite */
export function JahrAuswahl({ jahr, jahre, onWahl }: { jahr: number; jahre: readonly number[]; onWahl: (jahr: number) => void }) {
  return (
    <Field label="Jahr" hideLabel>
      {(control) => (
        <select {...control} value={jahr} onChange={(e) => onWahl(Number(e.target.value))}>
          {jahre.map((j) => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Auswahl des Monats, 1 bis 12 */
export function MonatAuswahl({ monat, onWahl }: { monat: number; onWahl: (monat: number) => void }) {
  return (
    <Field label="Monat" hideLabel>
      {(control) => (
        <select {...control} value={monat} onChange={(e) => onWahl(Number(e.target.value))}>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
