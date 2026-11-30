import type { QuoteLineKind } from "@haben/core";

/**
 * Art einer Angebotsposition: normal, optional oder Alternative zur Position davor (help.lexware.de, Artikel 547984
 * und 547989). Steht hinter der Bezeichnung in derselben Zeile; die Optionen sagen selbst, was sie bedeuten.
 */
export function LineKind({ index, kind, onKind }: { index: number; kind: QuoteLineKind | null; onKind: (value: QuoteLineKind | null) => void }) {
  return (
    // biome-ignore lint/plugin: Teil der Positionszeile (`.line-title`) neben der Bezeichnung; aria-label benennt die Auswahl
    <select
      className="line-kind"
      aria-label={`Art der Position ${index + 1}`}
      value={kind ?? ""}
      onChange={(e) => {
        const name = e.target.getAttribute("aria-label")!;
        onKind((e.target.value || null) as QuoteLineKind | null);
        // Wird die Position dabei Alternative oder hört auf, eine zu sein, wechselt sie den Block zum Verschieben
        // (useSortableList) und React hängt sie neu ein; die Auswahl behält trotzdem den Fokus.
        // ponytail: Suche über aria-label, bis #358 die Auswahl durch Aktionen an der Position ersetzt
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) document.querySelector<HTMLSelectElement>(`select[aria-label="${name}"]`)?.focus();
        });
      }}
    >
      <option value="">Zählt zur Summe</option>
      <option value="optional">Optional</option>
      <option value="alternative" disabled={index === 0}>
        Alternative zur Position davor
      </option>
    </select>
  );
}
