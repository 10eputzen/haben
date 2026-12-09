import { z } from "zod";

/*
 * Pflege eines Plugins (#2824): wer eine Anbindung pflegt, ob das Maintainer-Team oder Mitwirkende, und wann sie zuletzt
 * gegen den Anbieter geprüft wurde. Gilt für Umzüge (`UmzugsPlugin`) und Zahlungsdienste (`PspAdapter`) gleich; Oberfläche
 * und Tests lesen das Feld, nicht die README.
 */

export const pflegeSchema = z
  .object({
    /** GitHub-Konto oder -Team mit @, etwa „@name“ oder „@Speicherstadt/maintainer“ */
    wer: z.string().regex(/^@[\w-]+(\/[\w-]+)?$/, "GitHub-Konto mit @, etwa @name"),
    /** offiziell: pflegt das Maintainer-Team; mitwirkende: pflegt, wer es beigetragen hat */
    stand: z.enum(["offiziell", "mitwirkende"]),
    /** Tag der letzten Prüfung gegen den Anbieter (JJJJ-MM-TT) */
    geprueft: z.iso.date(),
  })
  .strict();

export type Pflege = z.infer<typeof pflegeSchema>;

/**
 * Prüft die Plugins aus `import.meta.glob("./*\/plugin.ts", { eager: true })`: Jedes exportiert als `default` ein Objekt
 * mit gültiger `pflege`, und seine Kennung ist der Name seines Ordners. Gibt je Fehler einen Satz zurück, leer, wenn alles
 * stimmt.
 */
export function pluginFehler(module: Record<string, unknown>, kennung: (plugin: Record<string, unknown>) => unknown): string[] {
  const fehler: string[] = [];
  for (const [pfad, modul] of Object.entries(module)) {
    const ordner = /([^/]+)\/plugin\.ts$/.exec(pfad)?.[1];
    const plugin = (modul as { default?: unknown } | null)?.default;
    if (!ordner || typeof plugin !== "object" || plugin === null) {
      fehler.push(`${pfad}: kein Plugin als default exportiert`);
      continue;
    }
    const p = plugin as Record<string, unknown>;
    if (kennung(p) !== ordner) fehler.push(`${pfad}: Kennung „${String(kennung(p))}“ passt nicht zum Ordner „${ordner}“`);
    const pflege = pflegeSchema.safeParse(p.pflege);
    if (!pflege.success) {
      const gruende = pflege.error.issues.map((i) => (i.path.length > 0 ? `${i.path.join(".")}: ${i.message}` : i.message));
      fehler.push(`${pfad}: pflege fehlt oder ist ungültig (${gruende.join("; ")})`);
    }
  }
  return fehler;
}
