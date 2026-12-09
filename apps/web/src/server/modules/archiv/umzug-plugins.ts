import type { Pflege, UmzugsPlugin } from "@haben/import";

/*
 * Alle Umzugs-Plugins aus packages/import/src/umzug/<id>/plugin.ts (#2824), ohne Liste: Vite sammelt die Ordner beim Bauen
 * ein (App, Vitest). Der Pfad geht über das Paket hinaus, weil nur apps/web Vite und dessen Typen kennt.
 *
 * Der Aufruf steht in einer Funktion, nicht beim Laden des Moduls: Bun ohne Vite kennt import.meta.glob nicht, und
 * archiv/index.ts lädt auch die Kommandozeile des Belegimports (datenimport/import-cli.ts). Sie ruft die Funktion nie auf.
 */
export function umzugsPluginModule() {
  return import.meta.glob<{ default: UmzugsPlugin }>("../../../../../../packages/import/src/umzug/*/plugin.ts", { eager: true });
}

/** Name und Pflege je Plugin für die Umzugsseite, nach Kennung */
export function umzugsPflege(): Record<string, { name: string; pflege: Pflege }> {
  return Object.fromEntries(Object.values(umzugsPluginModule()).map(({ default: p }) => [p.id, { name: p.name, pflege: p.pflege }]));
}
