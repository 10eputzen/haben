import { type BelegZahlung, belegZahlungAuskunft, documentStatusText, type ExtractionStatus } from "../lib/belegliste.ts";
import { formatDayMonth } from "../lib/format.ts";
import type { DocumentListStatus } from "@haben/core";
import { Status, type StatusLook } from "./Status.tsx";

/** Zahlungsstand in der Belegliste wie in der Rechnungsliste (InvoiceStatus): Bezahlt grün, Teilbezahlt als Auskunft, Offen ruhig */
const ZAHLUNG_LOOK: Record<DocumentListStatus, Omit<StatusLook, "text">> = { bezahlt: { tone: "ok" }, teilbezahlt: { tone: "info" }, offen: {} };

export function DocumentStatus({
  status,
  extractionStatus,
  cancelled = false,
  cancelledOn,
  lockedAt,
  uploadedAt,
  zahlung = null,
  keinBeleg = false,
}: {
  status: "neu" | "gebucht";
  extractionStatus: ExtractionStatus;
  /** Gebucht und per Gegenbuchung storniert (#237) */
  cancelled?: boolean;
  /** Für die Auskunft unter dem Status, soweit bekannt */
  cancelledOn?: string | null;
  lockedAt?: string | Date | null;
  uploadedAt?: string | Date | null;
  /** Nur die Belegliste: Zahlungsstand gebuchter Belege über das Geschäftskonto (#2187) */
  zahlung?: BelegZahlung | null;
  /** Laut KI gar kein Beleg (#2353) */
  keinBeleg?: boolean;
}) {
  const text = documentStatusText({ status, extractionStatus, cancelled, zahlung, keinBeleg });
  if (status === "gebucht" && cancelled)
    return (
      <Status tone="danger" detail={cancelledOn ? `am ${formatDayMonth(cancelledOn)}` : null}>
        {text}
      </Status>
    );
  if (status === "gebucht" && !cancelled && zahlung)
    return (
      <Status {...ZAHLUNG_LOOK[zahlung.stand]} detail={belegZahlungAuskunft(zahlung)}>
        {text}
      </Status>
    );
  if (status === "gebucht")
    return (
      <Status tone="ok" detail={lockedAt ? `am ${formatDayMonth(lockedAt)}` : null}>
        {text}
      </Status>
    );
  // Läuft: Der Punkt pulsiert, so sieht man auf einen Blick, welche Belege gerade ausgelesen werden
  if (extractionStatus === "laeuft")
    return (
      <Status tone="info" pulse>
        {text}
      </Status>
    );
  if (extractionStatus === "wartet") return <Status tone="info">{text}</Status>;
  // Ohne Auslesung bleibt der Beleg liegen, bis jemand die Angaben von Hand einträgt
  if (extractionStatus === "fehler")
    return (
      <Status tone="warn" emphasis="urgent" detail="Auslesen fehlgeschlagen">
        {text}
      </Status>
    );
  // Laut KI gar kein Beleg (#2353): ruhig statt „wartet auf dich“; ob er gelöscht wird, entscheidet man am Beleg
  if (keinBeleg) return <Status detail="laut KI">{text}</Status>;
  // Der Eingang wartet auf dich, wie „3 zu prüfen“ im Seitenkopf
  return (
    <Status tone="warn" emphasis="notice" detail={uploadedAt ? `hochgeladen ${formatDayMonth(uploadedAt)}` : null}>
      {text}
    </Status>
  );
}

export const SOURCE_LABEL = { zugferd: "ZUGFeRD", xrechnung: "XRechnung", ki: "KI", manuell: "Hand" } as const;
