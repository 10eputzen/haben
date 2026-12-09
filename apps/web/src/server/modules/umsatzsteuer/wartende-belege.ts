import { formatRateMonth, kursdatumBeleg, periodRange, rateMonth, type VatPeriod } from "@haben/core";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { loadCompany } from "../stammdaten/index.ts";
import { belegBuchungstagIn } from "./buchungstag-beleg.ts";

/*
 * Belege im Status „wartend“ (in Fremdwährung gebucht, der Kurs des BMF fehlt noch) stehen noch nicht im Journal und fehlen
 * deshalb in den Zahlen der Voranmeldung. Ein Entwurf oder die Vorschau bleibt möglich; gesendet wird nicht, solange einer
 * zum Zeitraum gehört: Eine spätere Endbuchung in einen gemeldeten Zeitraum lehnt Haben ab (der Beleg geht zurück auf „neu“),
 * die Meldung bliebe also still unvollständig.
 */

/**
 * Wartende Belege, die Haben in diesem Zeitraum bucht: Der Tag der Buchung ist der der Steuerentstehung oder, wenn sich dort
 * nicht buchen lässt, das Belegdatum (belegBuchungstagIn, wie beim Buchen), und er liegt im Zeitraum. Je Währung und
 * Kursmonat gezählt.
 */
export async function wartendeBelegeImZeitraum(period: VatPeriod): Promise<{ currency: string; month: string; belege: number }[]> {
  const { start, end } = periodRange(period);
  const d = schema.documents;
  const firma = await loadCompany();
  // Der Tag der Buchung liegt nie nach dem Belegdatum: ein Beleg davor kann nicht in den Zeitraum fallen
  const rows = await db
    .select({
      currency: d.currency,
      documentDate: d.documentDate,
      serviceFrom: d.serviceFrom,
      serviceTo: d.serviceTo,
      reverseCharge: d.reverseCharge,
      teilleistungen13b: d.teilleistungen13b,
      payment: d.payment,
      supplierContactId: d.supplierContactId,
      // Ohne Kurs steht gross noch auf 0: das Vorzeichen (Gutschrift) kommt aus den Beträgen laut Beleg
      // documents.id ausdrücklich: unqualifiziert bände drizzle "id" an document_amounts. Nur das Vorzeichen, kein Überlauf
      gross: sql<number>`coalesce((select sign(sum(a.original_net + a.original_tax)) from document_amounts a where a.document_id = "documents"."id"), 0)::int`,
    })
    .from(d)
    .where(and(eq(d.status, "wartend"), isNotNull(d.documentDate), gte(d.documentDate, start)));
  const je = new Map<string, { currency: string; month: string; belege: number }>();
  for (const r of rows) {
    const tag = await belegBuchungstagIn(db, r, firma);
    if (tag === null || tag < start || tag >= end) continue;
    const month = rateMonth(
      kursdatumBeleg({ belegdatum: r.documentDate!, leistungVon: r.serviceFrom, leistungBis: r.serviceTo, reverseCharge: r.reverseCharge }),
    );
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
