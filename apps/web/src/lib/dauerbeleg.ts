import type { DauerbelegValues } from "../components/DauerbelegForm.tsx";

/** Vorlage als JSON und Vertrag als Datei für die Server Function saveDauerbeleg */
export function dauerbelegFormData(id: string | null, values: DauerbelegValues, file: File | null): FormData {
  const data = new FormData();
  if (id) data.set("id", id);
  data.set("vorlage", JSON.stringify(values));
  if (file) data.set("datei", file);
  return data;
}

/** Eine Betragszeile einer Vorlage, wie das Formular sie speichert (#1975) */
export type VorlagenBetrag = DauerbelegValues["amounts"][number];

/**
 * Beträge einer Vorlage beim Speichern (#1975). Eine Zeile ohne eigene Kategorie trägt die Kategorie der Vorlage: Beim
 * Anlegen schreibt das Formular sie an jede Zeile, bei einer Vorlage aus der Zeit davor bleibt sie leer, damit ihr
 * Privatanteil in Prozent erhalten bleibt. Wechselt die Kategorie einer Vorlage mit Zeilenkategorie, ziehen die Zeilen
 * mit, die bisher nur die Kategorie der Vorlage trugen; eine eigene Position (etwa die Entnahme) bleibt stehen. Ohne das
 * zeigte die Vorlage die neue Kategorie, während jeder neue Beleg weiter auf das alte Konto buchte.
 */
export function vorlagenBetraege<Kategorie extends string>(
  betraege: readonly { taxRate: VorlagenBetrag["taxRate"]; net: number; tax: number }[],
  zeilen: readonly { category?: Kategorie | null; description?: string }[],
  vorlage: {
    /** Im Formular gewählte Kategorie der Vorlage */
    gewaehlt: Kategorie;
    /** Kategorie, mit der die Vorlage geladen wurde: nur zum Vergleich mit der Kategorie je Zeile */
    geladen: string;
    /** Neue Vorlage: Jede Zeile bekommt die gewählte Kategorie */
    neu: boolean;
  },
): { taxRate: VorlagenBetrag["taxRate"]; net: number; tax: number; category?: Kategorie | null; description: string }[] {
  // Trägt die Vorlage schon Positionen, ist eine Zeile ohne eigene Kategorie eine neu hinzugefügte („+ Steuersatz“).
  // Sie bekommt die Kategorie der Vorlage, sonst entstünde ein Mischzustand, in dem der Privatanteil still wegfiele.
  const traegtPositionen = zeilen.some((zeile) => zeile.category != null);
  return betraege.map((betrag, i) => {
    const zeile = zeilen[i] ?? {};
    return {
      ...betrag,
      category: zeilenKategorie(zeile.category ?? null, { ...vorlage, traegtPositionen }),
      description: zeile.description ?? "",
    };
  });
}

/** Kategorie, die die Zeile speichert: Die eigene bleibt, die der Vorlage zieht mit, ohne eigene Zeilenkategorie gilt sie nur beim Anlegen (#1975) */
function zeilenKategorie<Kategorie extends string>(
  eigene: Kategorie | null,
  vorlage: { gewaehlt: Kategorie; geladen: string; neu: boolean; traegtPositionen: boolean },
): Kategorie | undefined {
  if (eigene === null) return vorlage.neu || vorlage.traegtPositionen ? vorlage.gewaehlt : undefined;
  return eigene === vorlage.geladen ? vorlage.gewaehlt : eigene;
}
