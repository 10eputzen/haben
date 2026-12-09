import { previewWisoExport } from "../../wiso/parse.ts";
import { WisoParseError, type WisoPreview, type WisoVoucher } from "../../wiso/types.ts";
import { type UmzugsPlugin, type UmzugsZahlung, UmzugsLesefehler } from "../vertrag.ts";

/*
 * Umzug aus WISO Steuer (Modul EÜR) und WISO EÜR & Kasse (#2824, docs/wiso.md): liest den CSV-Export der Buchungen über den
 * Parser in packages/import/src/wiso und gibt je Buchung einen Beleg mit Zahlung zurück. Was das Plugin braucht und wie weit
 * es geprüft ist, steht in der README daneben.
 */

/**
 * WISO EÜR bucht nach Zahlung: „Zahlungsdatum“ ist der Tag des Zu- oder Abflusses. Als Zahlung festgehalten, zählt die
 * Einnahme bei Ist-Versteuerung im Abgleich in diesem Monat (legacyPayments); offen ist danach nichts. Neutrale Buchungen
 * (Saldovortrag, Geldtransit, Privat) sind kein Entgelt und bekommen keine. Gezahlt ist der Betrag aus dem CSV: Bei § 13b
 * UStG und innergemeinschaftlichem Erwerb bekommt der Lieferant nur das Netto (§ 14a Abs. 5 UStG), die Steuer ist keine Zahlung.
 */
function zahlung(item: WisoVoucher): UmzugsZahlung | null {
  if (item.neutral) return null;
  const { date } = item.voucher;
  return { status: "paid", openAmount: 0, paidDate: date, items: [{ type: "payment", date, amount: item.paid }] };
}

/** Notiz zur Original-CSV im Archiv */
export const WISO_ORIGINAL_NOTIZ = "WISO-Originalexport (Buchungen CSV)";

export default {
  id: "wiso",
  name: "WISO",
  pflege: { wer: "@Speicherstadt", stand: "offiziell", geprueft: "2026-12-09" },
  braucht: { art: "datei", beschreibung: "CSV-Export der Buchungen (Daten Export › Buchungen als CSV-Datei)" },
  lies({ bytes }, { kontenrahmen }) {
    let vorschau: WisoPreview;
    try {
      vorschau = previewWisoExport(bytes, kontenrahmen);
    } catch (error) {
      if (error instanceof WisoParseError) throw new UmzugsLesefehler(error.message, { cause: error });
      throw error;
    }
    return {
      belege: vorschau.vouchers.map((item) => ({ beleg: item.voucher, zahlung: zahlung(item), roh: item.raw })),
      jahre: vorschau.years,
      originalNotiz: WISO_ORIGINAL_NOTIZ,
      vorschau,
    };
  },
} satisfies UmzugsPlugin<WisoPreview>;
