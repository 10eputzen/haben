/*
 * Regeln für Plugins im eigenen Ordner (#2824): `<kennung>/plugin.ts` exportiert das Plugin als `default`, seine Kennung ist
 * der Name des Ordners, und daneben liegt eine README für Menschen (Voraussetzungen, wer pflegt, zuletzt geprüft).
 */

/**
 * Prüft die Plugins aus `import.meta.glob("./*\/plugin.ts", { eager: true })`. `hatReadme` sagt zu einem Pfad aus dem
 * Glob, ob daneben eine README.md liegt. Gibt je Fehler einen Satz zurück, leer, wenn alles stimmt.
 */
export function pluginFehler(
  module: Record<string, unknown>,
  kennung: (plugin: Record<string, unknown>) => unknown,
  hatReadme: (pfad: string) => boolean,
): string[] {
  const fehler: string[] = [];
  for (const [pfad, modul] of Object.entries(module)) {
    const ordner = /([^/]+)\/plugin\.ts$/.exec(pfad)?.[1];
    const plugin = (modul as { default?: unknown } | null)?.default;
    if (!ordner || typeof plugin !== "object" || plugin === null) {
      fehler.push(`${pfad}: kein Plugin als default exportiert`);
      continue;
    }
    const id = kennung(plugin as Record<string, unknown>);
    if (id !== ordner) fehler.push(`${pfad}: Kennung „${String(id)}“ passt nicht zum Ordner „${ordner}“`);
    if (!hatReadme(pfad)) fehler.push(`${pfad}: README.md im Ordner fehlt`);
  }
  return fehler;
}
