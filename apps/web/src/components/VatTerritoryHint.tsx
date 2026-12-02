import { vatTerritory, type VatTerritory } from "@haben/core";

/** Prüfhinweis mit Herkunft, ohne die gewählte Behandlung zu ändern. */
export function VatTerritoryHint({
  id,
  country,
  postalCode,
  confirmed,
}: {
  id: string;
  country?: string;
  postalCode?: string;
  confirmed?: VatTerritory | null;
}) {
  const territory = vatTerritory(country, postalCode, confirmed);
  if (!territory) return null;
  const ausdrücklich = confirmed && vatTerritory(country, undefined, confirmed);
  return (
    <p id={id} className="field-hint" role="status" style={{ margin: 0, gridColumn: "1 / -1" }}>
      <span>{territory}: umsatzsteuerlich Drittland. Anschrift und gewählte Umsatzsteuer-Behandlung prüfen.</span>{" "}
      <span>{ausdrücklich ? "Ausdrücklich angegeben und bestätigt." : "Anhand der PLZ erkannt."}</span>
    </p>
  );
}
