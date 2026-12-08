import { type KilometergeldAnbieter, kilometergeldDE } from "./kilometergeld.ts";

/**
 * Was ein Länderpaket an Stelle der deutschen Umsetzung liefern kann (#2359). Ein Fork wie Haben AT legt dafür eine
 * Datei `packages/<paket>/src/land.ts` an, die `land` exportiert; die App findet sie beim Bauen (`apps/web/src/lib/land.ts`).
 * Was das Paket nicht liefert, bleibt deutsch.
 */
export interface Land {
  kilometergeld: KilometergeldAnbieter;
}

export const LAND_DE: Land = { kilometergeld: kilometergeldDE };

/** Wählt aus den gefundenen Länderpaketen; ohne Paket gilt Deutschland, mehr als eines ist ein Fehler im Aufbau */
export function waehleLand(pakete: Record<string, { land?: Partial<Land> }>): Land {
  const gefunden = Object.entries(pakete);
  // Eine land.ts ohne Export `land` ist ein Fehler im Paket, kein Grund, still deutsch zu rechnen
  const ohneLand = gefunden.filter(([, modul]) => !modul.land).map(([pfad]) => pfad);
  if (ohneLand.length > 0) throw new Error(`Länderpaket ohne Export land: ${ohneLand.join(", ")}`);
  if (gefunden.length > 1) throw new Error(`Mehr als ein Länderpaket: ${gefunden.map(([pfad]) => pfad).join(", ")}`);
  return { ...LAND_DE, ...gefunden[0]?.[1].land };
}
