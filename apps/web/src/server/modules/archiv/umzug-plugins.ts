import type { UmzugsPlugin } from "@haben/import";

/*
 * Alle Umzugs-Plugins aus packages/import/src/umzug/<id>/plugin.ts (#2824), ohne Liste: Vite sammelt die Ordner beim Bauen
 * ein (App, Vitest). Der Pfad geht über das Paket hinaus, weil nur apps/web Vite und dessen Typen kennt. Heute liest nur
 * der Test die Liste; die Auswahl auf der Umzugsseite kommt noch aus migration-quellen.ts.
 *
 * Der Aufruf steht in einer Funktion, nicht beim Laden des Moduls: Bun ohne Vite kennt import.meta.glob nicht, und
 * archiv/index.ts lädt auch die Kommandozeile des Belegimports (datenimport/import-cli.ts).
 */
export function umzugsPluginModule() {
  return import.meta.glob<{ default: UmzugsPlugin }>("../../../../../../packages/import/src/umzug/*/plugin.ts", { eager: true });
}
