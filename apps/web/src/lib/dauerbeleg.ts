import { PRIVATENTNAHME } from "@haben/core";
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
 * Beträge einer Vorlage beim Speichern (#1975). Jede Zeile ist eine Position mit Kategorie: Eine Zeile ohne eigene
 * Kategorie (neu angelegt oder „+ Steuersatz“) bekommt die Kategorie der Vorlage. Wechselt die Kategorie der Vorlage,
 * ziehen die Zeilen mit, die bisher nur die Kategorie der Vorlage trugen; eine eigene Position (etwa die Entnahme)
 * bleibt stehen. Ohne das zeigte die Vorlage die neue Kategorie, während jeder neue Beleg weiter auf das alte Konto buchte.
 * Schlüssel und Verweis einer Zeile gehen mit; passt ein Verweis nicht mehr (Zeile entfernt, anderer Satz, selbst keine
 * Entnahme mehr), fällt er weg, denn maßgeblich ist der Betrag der Entnahme, nicht der Verweis.
 */
export function vorlagenBetraege<Kategorie extends string>(
  betraege: readonly { taxRate: VorlagenBetrag["taxRate"]; net: number; tax: number }[],
  zeilen: readonly (Pick<VorlagenBetrag, "description" | "parentKey" | "kost1Id" | "kost2Id"> & { category?: Kategorie | null; zeilenKey?: string })[],
  vorlage: {
    /** Im Formular gewählte Kategorie der Vorlage */
    gewaehlt: Kategorie;
    /** Kategorie, mit der die Vorlage geladen wurde: nur zum Vergleich mit der Kategorie je Zeile */
    geladen: string;
  },
): (VorlagenBetrag & { category: Kategorie; description: string })[] {
  const gespeichert = betraege.map((betrag, i) => {
    const { category, description, kost1Id, kost2Id, zeilenKey } = zeilen[i] ?? {};
    const eigene = category ?? null;
    return {
      ...betrag,
      category: eigene === null || eigene === vorlage.geladen ? vorlage.gewaehlt : eigene,
      description: description ?? "",
      ...(kost1Id == null ? {} : { kost1Id }),
      ...(kost2Id == null ? {} : { kost2Id }),
      ...(zeilenKey ? { key: zeilenKey } : {}),
    };
  });
  return gespeichert.map((zeile, i) => {
    const parentKey = zeilen[i]?.parentKey;
    const ausgang = parentKey ? gespeichert.find((z) => z.key === parentKey) : undefined;
    const passt = ausgang && zeile.category === PRIVATENTNAHME && ausgang.category !== PRIVATENTNAHME && ausgang.taxRate === zeile.taxRate;
    return passt ? { ...zeile, parentKey: parentKey! } : zeile;
  });
}

/**
 * Ob es den Satz einer Zeile schon darüber gibt (#1975): je Kategorie einmal, wie der Server prüft (dauerbelegProbleme).
 * Neben einer Zeile darf eine Entnahme mit demselben Satz stehen. Eine Zeile ohne eigene Kategorie trägt die der Vorlage.
 */
export function satzSchonDarueber(zeilen: readonly { taxRate: number; category?: string | null }[], i: number, kategorie: string): boolean {
  const schluessel = (z: { taxRate: number; category?: string | null }) => `${z.category ?? kategorie}|${z.taxRate}`;
  return zeilen.findIndex((z) => schluessel(z) === schluessel(zeilen[i]!)) < i;
}

/** Eine gespeicherte Zeile ohne Betrag, deren Satz eine andere Zeile mit Betrag trägt: Sie steht mit 0,00 da, nicht leer */
export function nullNebenBetrag(zeilen: readonly { taxRate: number; net: number; tax: number }[], i: number): boolean {
  const zeile = zeilen[i]!;
  return zeile.net === 0 && zeile.tax === 0 && zeilen.some((z, j) => j !== i && z.taxRate === zeile.taxRate && (z.net !== 0 || z.tax !== 0));
}
