import { type Land, waehleLand } from "@haben/core";

/**
 * Das Land dieser Installation (#2359). Ein Fork legt ein Länderpaket mit `packages/<paket>/src/land.ts` an, das
 * `land` exportiert; Vite bindet es beim Bauen ein, für Server und Browser gleich. In Haben gibt es keins, dann gilt
 * Deutschland. Der Pfad geht an den Modulgrenzen vorbei, weil die App das Paket des Forks nicht als Abhängigkeit kennt.
 *
 * Erst beim Aufruf ausgewertet: Kommandozeile und Worker laden Servermodule mit Bun ohne Vite, dort gibt es
 * `import.meta.glob` nicht; sie brauchen das Land nicht und dürfen am Laden des Moduls nicht scheitern.
 */
let gewaehlt: Land | undefined;

export function land(): Land {
  gewaehlt ??= waehleLand(import.meta.glob<{ land?: Partial<Land> }>("../../../../packages/*/src/land.ts", { eager: true }));
  return gewaehlt;
}
