import { sql } from "drizzle-orm";
import { ohneJit } from "../../db/ohne-jit.ts";
import {
  datevBelegnummern,
  datevInternalId,
  datevNormalisierteNummer,
  datevOhneBelegnummer,
  datevOpenBooking,
  type DatevBookingFields,
} from "./datev-belegnummer.ts";

/** Felder einer Buchung des DATEV-Stapels unter dem Alias `b`, wie Abgleich und Liste sie prüfen (#1355) */
const STACK_FIELDS: DatevBookingFields = {
  number: "b.voucher_field1",
  link: "b.document_link",
  file: "b.file_id",
  date: "b.date",
  contra: "b.contra_account",
};

/** Zahlen einer Buchungszeile im Abgleich: gefunden, offen, ohne Belegnummer */
export interface DatevBookingCounts {
  total: number;
  unmatched: number;
  withoutNumber: number;
}

/**
 * Zählung der Buchungen des DATEV-Stapels je Jahr für den Abgleich. `unmatched` ist offen im Sinne von
 * `datevOpenBooking`, aber mit gefülltem Belegfeld; `withoutNumber` sind die Buchungen ohne Belegnummer: leeres Feld,
 * interne Kennung von sevDesk oder ein Belegfeld ohne eine einzige Ziffer (#1355). Ein Belegfeld ohne Ziffer zählt dabei
 * wie ein leeres Feld und ist kein offener Punkt.
 *
 * Ohne JIT: Die Filter prüfen je Zeile Beleglinks und Kontoart, die geschätzten Kosten liegen weit über der Ausführung
 * (docs/entwicklung.md, „Abgleich je Jahr“).
 */
export async function datevBookingCounts(kontenrahmen: "SKR03" | "SKR04"): Promise<Map<number, DatevBookingCounts>> {
  const rows = await ohneJit((tx) =>
    tx.execute<{
      year: number;
      total: number;
      unmatched: number;
      without_number: number;
    }>(datevBookingCountsSql(kontenrahmen)),
  );
  return new Map(
    rows.map((row) => [
      Number(row.year),
      {
        total: row.total,
        unmatched: row.unmatched,
        withoutNumber: row.without_number,
      },
    ]),
  );
}

export function datevBookingCountsSql(kontenrahmen: "SKR03" | "SKR04") {
  const nummerGefunden = sql<boolean>`nummern.schluessel is not null`;
  const offen = datevOpenBooking(STACK_FIELDS, kontenrahmen, nummerGefunden);
  const interneKennung = datevInternalId(STACK_FIELDS.number, nummerGefunden);
  const keineNummer = datevOhneBelegnummer(STACK_FIELDS.number);
  return sql`
    with nummern as (${datevBelegnummern()}), einordnung as (
      select extract(year from b.date)::int as year, b.voucher_field1 = '' as leer,
        ${offen} as offen, ${interneKennung} as intern, ${keineNummer} as keine_nummer
      from datev_bookings b left join nummern on nummern.schluessel = ${datevNormalisierteNummer(STACK_FIELDS.number)}
    )
    select year, count(*)::int as total,
      count(*) filter (where not leer and offen and not keine_nummer)::int as unmatched,
      count(*) filter (where leer or intern or (offen and keine_nummer))::int as without_number
    from einordnung group by year`;
}

/**
 * Detailtext der Prüfung „Jede Buchung mit Belegnummer findet ihren Beleg“. Buchungen ohne Belegnummer brauchen nicht
 * immer einen Beleg: leere Felder, interne Kennungen von sevDesk und Belegfelder ohne eine einzige Ziffer stehen nur
 * als Zahl daneben (#1355).
 */
export function bookingsCheckDetail(bookings: DatevBookingCounts): string {
  return [
    bookings.unmatched === 0 ? "alle gefunden" : `${bookings.unmatched} ohne passenden Beleg`,
    bookings.withoutNumber > 0 ? `${bookings.withoutNumber} ohne Belegnummer` : "",
  ]
    .filter(Boolean)
    .join(", ");
}
