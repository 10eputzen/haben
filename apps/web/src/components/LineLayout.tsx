import { formatEuro, LINE_DESCRIPTION_MAX } from "@haben/core";
import type { ActionMenuItem } from "./MoreActionsMenu.tsx";

// Gliederung einer Position (#2084): Überschrift davor, Zwischensumme danach, Preis ausgeblendet. Alles nur fürs Blatt;
// Beträge, Steuer und E-Rechnung bleiben gleich.

/** Gliederung im Eingabestand einer Position, in Rechnung, Angebot und wiederkehrender Rechnung gleich */
export interface LineLayoutState {
  /** null = keine Überschrift, "" = Feld offen und noch leer */
  heading: string | null;
  subtotalAfter: boolean;
  hidePrice: boolean;
}

/** Punkte im Menü `⋯` der Position; jeder schaltet um und nennt, was er tut */
export function lineLayoutActions(line: LineLayoutState, change: (patch: Partial<LineLayoutState>) => void): ActionMenuItem[] {
  return [
    {
      key: "ueberschrift",
      label: line.heading === null ? "Überschrift davor" : "Überschrift entfernen",
      onSelect: () => change({ heading: line.heading === null ? "" : null }),
    },
    {
      key: "zwischensumme",
      label: line.subtotalAfter ? "Zwischensumme entfernen" : "Zwischensumme danach",
      onSelect: () => change({ subtotalAfter: !line.subtotalAfter }),
    },
    {
      key: "preis",
      label: line.hidePrice ? "Preis im PDF zeigen" : "Preis im PDF ausblenden",
      onSelect: () => change({ hidePrice: !line.hidePrice }),
    },
  ];
}

/** Überschrift über der Position: eigenes Feld, solange sie gesetzt ist; leer gelassen steht keine auf dem Blatt */
export function LineHeading({ index, value, onChange }: { index: number; value: string; onChange: (heading: string) => void }) {
  return (
    <input
      className="line-heading"
      aria-label={`Überschrift über Position ${index + 1}`}
      placeholder="Überschrift, z. B. „Paket“"
      value={value}
      maxLength={LINE_DESCRIPTION_MAX}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Zwischensumme nach der Position, wie sie auf dem Blatt steht: Beträge seit der vorigen; „–“, solange eine Position unvollständig ist */
export function LineSubtotal({ amount }: { amount: number | null }) {
  return (
    <div className="line-subtotal">
      <span>Zwischensumme</span>
      <span className="num">{amount === null || Number.isNaN(amount) ? "–" : formatEuro(amount)}</span>
    </div>
  );
}

/** Hinweis an einer Position mit ausgeblendetem Preis; die Rechnung trägt ihn weiter in der E-Rechnung */
export function LineHiddenPrice({ quote }: { quote: boolean }) {
  return (
    <p className="line-note small muted">
      {quote ? "Preis im PDF ausgeblendet." : "Preis im PDF ausgeblendet. Die E-Rechnung (XML) nennt ihn weiter, wie jede Position."}
    </p>
  );
}
