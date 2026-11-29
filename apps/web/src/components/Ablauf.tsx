import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";

/**
 * Leiste mit den Schritten einer Seite, die eine feste Reihenfolge hat, und dem Satz darunter (DESIGN.md, Ablauf). `schritt`
 * ist der aktuelle Schritt ab 1, null heißt alles erledigt. Erledigt sind die Schritte davor; `erledigt` setzt das je Schritt,
 * wenn ein früherer noch nachzuholen ist. Erledigtes trägt Haken und Wort, nicht nur Farbe.
 */
export function Ablauf({
  label,
  schritte,
  schritt,
  erledigt,
  satz,
}: {
  label: string;
  schritte: readonly string[];
  schritt: number | null;
  erledigt?: readonly boolean[];
  satz: ReactNode;
}) {
  return (
    <section className="card ablauf" aria-label={label}>
      <ol className="ablauf-schritte">
        {schritte.map((name, index) => {
          const nummer = index + 1;
          const fertig = erledigt?.[index] ?? (schritt === null || nummer < schritt);
          return (
            <li key={name} aria-current={nummer === schritt ? "step" : undefined} className={fertig ? "ablauf-erledigt" : undefined}>
              <span className="ablauf-marke" aria-hidden="true">
                {fertig ? <Icon name="check" size={12} /> : nummer}
              </span>
              {name}
              {fertig && <span className="visually-hidden"> (erledigt)</span>}
            </li>
          );
        })}
      </ol>
      {satz && <p className="ablauf-satz">{satz}</p>}
    </section>
  );
}
