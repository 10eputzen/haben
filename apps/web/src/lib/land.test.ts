import { existsSync, readdirSync } from "node:fs";
import { kilometergeldDE } from "@haben/core";
import { describe, expect, it } from "vitest";
import { land } from "./land.ts";

// Die Länderpakete laut Dateisystem; derselbe Test läuft auch in einem Fork wie Haben AT, der eins mitbringt
const packages = new URL("../../../../packages/", import.meta.url);
const laenderpakete = readdirSync(packages).filter((name) => existsSync(new URL(`${name}/src/land.ts`, packages)));

describe("Land der Installation (#2359)", () => {
  it("findet das Länderpaket über den Pfad in land.ts, ohne Paket gilt das deutsche Kilometergeld", async () => {
    expect(laenderpakete.length).toBeLessThanOrEqual(1);
    const paket = laenderpakete[0];
    if (paket === undefined) {
      expect(land().kilometergeld).toBe(kilometergeldDE);
    } else {
      // Verglichen werden die Daten des Anbieters, nicht die Funktionen: der dynamische Import kann eine eigene Instanz laden
      const modul = (await import(new URL(`${paket}/src/land.ts`, packages).href)) as { land: { kilometergeld?: typeof kilometergeldDE } };
      const erwartet = modul.land.kilometergeld ?? kilometergeldDE;
      expect({ fahrzeuge: land().kilometergeld.fahrzeuge, hinweis: land().kilometergeld.hinweis }).toEqual({
        fahrzeuge: erwartet.fahrzeuge,
        hinweis: erwartet.hinweis,
      });
    }
  });
});
