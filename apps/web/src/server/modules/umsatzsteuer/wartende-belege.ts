import { addDays, formatRateMonth, type VatPeriod, periodRange } from "@haben/core";
import { and, eq, gte, isNotNull, lt, or } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";

/*
 * Belege im Status „wartend“ (in Fremdwährung gebucht, der Kurs des BMF fehlt noch) stehen noch nicht im Journal und fehlen
 * deshalb in den Zahlen der Voranmeldung. Ein Entwurf oder die Vorschau bleibt möglich; gesendet wird nicht, solange einer
 * zum Zeitraum gehört: Eine spätere Endbuchung in einen gemeldeten Zeitraum lehnt Haben ab (der Beleg geht zurück auf „neu“),
 * die Meldung bliebe also still unvollständig.
 */

/**
 * Wartende Belege, deren Steuer im Zeitraum entstehen kann: Belegdatum im Zeitraum, bei § 13b und Erwerb auch im Monat davor
 * (die Steuer entsteht spätestens mit Ablauf des Folgemonats, belegBuchungstag). Je Währung und Kursmonat gezählt.
 */
export async function wartendeBelegeImZeitraum(period: VatPeriod): Promise<{ currency: string; month: string; belege: number }[]> {
  const { start, end } = periodRange(period);
  const d = schema.documents;
  const vorMonat = addDays(start, -31).slice(0, 7);
  const rows = await db
    .select({ currency: d.currency, documentDate: d.documentDate, serviceFrom: d.serviceFrom, serviceTo: d.serviceTo, reverseCharge: d.reverseCharge })
    .from(d)
    .where(
      and(
        eq(d.status, "wartend"),
        isNotNull(d.documentDate),
        or(
          and(gte(d.documentDate, start), lt(d.documentDate, end)),
          and(isNotNull(d.reverseCharge), gte(d.documentDate, `${vorMonat}-01`), lt(d.documentDate, start)),
        ),
      ),
    );
  const je = new Map<string, { currency: string; month: string; belege: number }>();
  for (const r of rows) {
    const month = (r.serviceTo ?? r.serviceFrom ?? r.documentDate!).slice(0, 7);
    const key = `${r.currency}/${month}`;
    const e = je.get(key) ?? { currency: r.currency, month, belege: 0 };
    e.belege++;
    je.set(key, e);
  }
  return [...je.values()];
}

/** Text für Vorprüfung und Sendesperre: Währung, Monat und was zu tun ist; null ohne wartende Belege */
export async function wartendeBelegeText(period: VatPeriod): Promise<string | null> {
  const wartend = await wartendeBelegeImZeitraum(period);
  if (wartend.length === 0) return null;
  const n = wartend.reduce((s, w) => s + w.belege, 0);
  const kurse = wartend.map((w) => `${w.currency} ${formatRateMonth(w.month)}`).join(", ");
  return `${n} ${n === 1 ? "Beleg wartet" : "Belege warten"} auf den Umrechnungskurs (${kurse}) und ${n === 1 ? "fehlt" : "fehlen"} in dieser Voranmeldung. Ruf die Kurse unter Einstellungen › Fremdwährung ab oder trag den veröffentlichten BMF-Kurs ein; Haben bucht sie dann.`;
}
