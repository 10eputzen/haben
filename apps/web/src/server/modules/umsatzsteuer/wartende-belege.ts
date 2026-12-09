import { buchungstagBeleg, formatRateMonth, periodRange, type VatPeriod } from "@haben/core";
import { and, eq, gte, isNotNull } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";

/*
 * Belege im Status „wartend“ (in Fremdwährung gebucht, der Kurs des BMF fehlt noch) stehen noch nicht im Journal und fehlen
 * deshalb in den Zahlen der Voranmeldung. Ein Entwurf oder die Vorschau bleibt möglich; gesendet wird nicht, solange einer
 * zum Zeitraum gehört: Eine spätere Endbuchung in einen gemeldeten Zeitraum lehnt Haben ab (der Beleg geht zurück auf „neu“),
 * die Meldung bliebe also still unvollständig.
 */

/**
 * Wartende Belege, deren Steuer im Zeitraum entsteht: der Tag der Steuerentstehung (buchungstagBeleg, wie beim Buchen) liegt im
 * Zeitraum, bei § 13b und Erwerb also auch vor dem Belegdatum. Je Währung und Kursmonat gezählt.
 */
export async function wartendeBelegeImZeitraum(period: VatPeriod): Promise<{ currency: string; month: string; belege: number }[]> {
  const { start, end } = periodRange(period);
  const d = schema.documents;
  // Der Tag der Steuerentstehung liegt nie nach dem Belegdatum: ein Beleg davor kann nicht in den Zeitraum fallen
  const rows = await db
    .select({
      currency: d.currency,
      documentDate: d.documentDate,
      serviceFrom: d.serviceFrom,
      serviceTo: d.serviceTo,
      reverseCharge: d.reverseCharge,
      teilleistungen13b: d.teilleistungen13b,
    })
    .from(d)
    .where(and(eq(d.status, "wartend"), isNotNull(d.documentDate), gte(d.documentDate, start)));
  const je = new Map<string, { currency: string; month: string; belege: number }>();
  for (const r of rows) {
    const tag = buchungstagBeleg({
      belegdatum: r.documentDate!,
      leistungVon: r.serviceFrom,
      leistungBis: r.serviceTo,
      reverseCharge: r.reverseCharge,
      teilleistungen13b: r.teilleistungen13b,
    });
    // Lässt sich am Tag der Steuerentstehung nicht buchen (abgeschlossenes Jahr, Gutschrift, DATEV-Konten), bucht Haben zum
    // Belegdatum (belegBuchungstagIn): Der Beleg zählt dann für beide Zeiträume, lieber zu viel gesperrt als still vergessen
    const imZeitraum = (t: string) => t >= start && t < end;
    if (!imZeitraum(tag) && !imZeitraum(r.documentDate!)) continue;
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
