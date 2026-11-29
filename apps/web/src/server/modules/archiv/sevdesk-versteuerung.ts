import { monthsOfPeriod, periodLabel, type Versteuerung } from "@haben/core";

/*
 * Versteuerungsart in sevDesk gegen die Einstellung in Haben (#472). sevDesk nennt sie nur in den übermittelten
 * Voranmeldungen (`actualTaxation` in GET /VatReport, siehe packages/import/src/sevdesk/voranmeldung.ts); die OpenAPI hat
 * dafür kein Feld an SevClient oder in den Einstellungen. Sie gilt deshalb je Zeitraum, und ein Wechsel zwischen Jahren
 * zeigt sich als Wechsel zwischen Voranmeldungen. Haben warnt nur, es stellt nichts um.
 */

export type SevVatTaxation = {
  year: number;
  /** wie vat_returns.month: 1–12 Monat, 41–44 Quartal; null bei unbekanntem Zeitraum */
  month: number | null;
  periodText: string;
  submittedAt: Date | null;
  /** null, wenn die Voranmeldung die Versteuerung nicht nennt */
  actualTaxation: boolean | null;
  corrected: boolean;
  externalId: string;
};

type Zeitraum = { year: number; label: string; versteuerung: Versteuerung; first: number; last: number };

export type VersteuerungAbweichung = {
  haben: Versteuerung;
  sevdesk: Versteuerung;
  /** Abweichende Zeiträume, aufeinanderfolgende zusammengefasst, z. B. „4. Quartal 2023 bis März 2025“ */
  zeitraeume: string[];
  /** Erster Zeitraum nach der letzten Abweichung, ab dem sevDesk wie Haben übermittelt hat; null, wenn der jüngste abweicht */
  seitPassend: string | null;
  /** Abweichende Zeiträume je Jahr, zusammengefasst wie oben */
  jahre: Map<number, string[]>;
};

const NAME: Record<Versteuerung, string> = { ist: "Ist", soll: "Soll" };

const monthIndex = (year: number, month: number) => year * 12 + month - 1;

/** Später übermittelt, bei gleichem Zeitpunkt die Berichtigung, sonst fest nach Kennung: unabhängig von der Reihenfolge */
function neuer(a: SevVatTaxation, b: SevVatTaxation): boolean {
  const at = (r: SevVatTaxation) => r.submittedAt?.getTime() ?? 0;
  if (at(a) !== at(b)) return at(a) > at(b);
  if (a.corrected !== b.corrected) return a.corrected;
  return a.externalId > b.externalId;
}

/**
 * Je Zeitraum gilt die zuletzt übermittelte Voranmeldung, auch eine berichtigte. Nennt sie die Versteuerung nicht, ist sie
 * für den Zeitraum unbekannt; eine ältere Voranmeldung tritt dann nicht an ihre Stelle.
 */
function zeitraeume(reports: readonly SevVatTaxation[]): Zeitraum[] {
  const latest = new Map<string, SevVatTaxation>();
  for (const r of reports) {
    const key = `${r.year}/${r.month ?? r.periodText}`;
    const before = latest.get(key);
    if (!before || neuer(r, before)) latest.set(key, r);
  }
  return [...latest.values()]
    .flatMap((r) => (r.actualTaxation == null ? [] : [{ ...r, actualTaxation: r.actualTaxation }]))
    .map((r) => {
      const versteuerung: Versteuerung = r.actualTaxation ? "ist" : "soll";
      if (r.month == null) {
        // Unbekannter Zeitraum: steht für sich, nach dem Jahr einsortiert, und schließt an nichts an
        return { year: r.year, label: `${r.year} (${r.periodText})`, versteuerung, first: monthIndex(r.year, 1) - 0.5, last: Number.NaN };
      }
      const months = monthsOfPeriod({ year: r.year, month: r.month });
      return {
        year: r.year,
        label: periodLabel({ year: r.year, month: r.month }),
        versteuerung,
        first: monthIndex(months[0]!.year, months[0]!.month),
        last: monthIndex(months.at(-1)!.year, months.at(-1)!.month),
      };
    })
    .sort((a, b) => a.first - b.first);
}

/** Folgen aufeinanderfolgender Zeiträume mit derselben Versteuerung; eine Lücke beginnt eine neue Folge */
function folgen(list: readonly Zeitraum[]): Zeitraum[][] {
  const result: Zeitraum[][] = [];
  for (const z of list) {
    const current = result.at(-1);
    const prev = current?.at(-1);
    if (current && prev && prev.versteuerung === z.versteuerung && z.first === prev.last + 1) current.push(z);
    else result.push([z]);
  }
  return result;
}

const spanne = (run: readonly Zeitraum[]) => (run.length === 1 ? run[0]!.label : `${run[0]!.label} bis ${run.at(-1)!.label}`);

const abweichend = (list: readonly Zeitraum[], haben: Versteuerung) =>
  folgen(list)
    .filter((run) => run[0]!.versteuerung !== haben)
    .map(spanne);

/** Wo sevDesk anders versteuert hat als Haben; null, wenn alles passt oder keine Voranmeldung die Art nennt */
export function versteuerungAbweichung(reports: readonly SevVatTaxation[], haben: Versteuerung): VersteuerungAbweichung | null {
  const list = zeitraeume(reports);
  const anders = abweichend(list, haben);
  if (anders.length === 0) return null;
  const jahre = new Map<number, string[]>();
  for (const year of new Set(list.map((z) => z.year))) {
    const imJahr = abweichend(
      list.filter((z) => z.year === year),
      haben,
    );
    if (imJahr.length > 0) jahre.set(year, imJahr);
  }
  const letzteAbweichung = list.findLastIndex((z) => z.versteuerung !== haben);
  return {
    haben,
    sevdesk: haben === "ist" ? "soll" : "ist",
    zeitraeume: anders,
    seitPassend: list[letzteAbweichung + 1]?.label ?? null,
    jahre,
  };
}

/** Hinweis über dem Abgleich: was abweicht, ab wann, und dass die Einstellung bei der Person liegt */
export function versteuerungHinweis(a: VersteuerungAbweichung): string {
  const seit = a.seitPassend ? ` Seit ${a.seitPassend} übermittelt sevDesk wie Haben nach ${NAME[a.haben]}.` : "";
  return (
    `sevDesk hat nach ${NAME[a.sevdesk]} übermittelt, Haben steht auf ${NAME[a.haben]}: ${a.zeitraeume.join(", ")}.${seit} ` +
    "Dort kann die Umsatzsteuer je Monat von den Voranmeldungen abweichen. Haben stellt nichts selbst um."
  );
}

/** Hinweis im Jahr: welche Zeiträume des Jahres abweichen */
export function versteuerungJahrHinweis(a: VersteuerungAbweichung, year: number): string | null {
  const imJahr = a.jahre.get(year);
  if (!imJahr) return null;
  return `In sevDesk nach ${NAME[a.sevdesk]} übermittelt: ${imJahr.join(", ")}. Haben rechnet nach ${NAME[a.haben]}; die Umsatzsteuer je Monat kann dort von den Voranmeldungen abweichen.`;
}
