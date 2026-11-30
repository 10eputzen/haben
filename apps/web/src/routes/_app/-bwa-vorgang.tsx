import { Link } from "@tanstack/react-router";
import { JOURNAL_SOURCE, VorgangLink, vorgangZumBeleg } from "../../components/Ledger.tsx";
import { siehtSeite } from "../../lib/rollen.ts";
import type { BwaVorgang } from "../../server/modules/auswertungen/index.ts";

/**
 * Wohin ein Vorgang der BWA führt: zur Rechnung oder zum Beleg (vorgangZumBeleg, wie Journal und Bankabgleich, #2270), sonst
 * (Lohn- und Umsatzsteuerzahlungen) zur Buchung im Kontenblatt, an ihrem Tag und dort markiert (#1635). Ohne Konto oder ohne
 * Recht auf das Kontenblatt nur die Herkunft.
 */
export function BwaVorgangLink({ v, rolle }: { v: BwaVorgang; rolle: string }) {
  const ziel = vorgangZumBeleg({ invoiceId: v.rechnungId, documentId: v.belegId });
  if (ziel)
    return (
      <VorgangLink vorgang={ziel} rolle={rolle}>
        {ziel.to === "/rechnungen/$id" ? "Rechnung" : "Beleg"} {v.text}
      </VorgangLink>
    );
  const herkunft = JOURNAL_SOURCE[v.sourceType as keyof typeof JOURNAL_SOURCE] ?? v.sourceType;
  if (!v.konto || !siehtSeite(rolle, `/konten/${v.konto}`)) return <>{herkunft}</>;
  return (
    <Link
      to="/konten/$konto"
      params={{ konto: v.konto }}
      search={{ jahr: Number(v.buchungsdatum.slice(0, 4)), von: v.buchungsdatum, bis: v.buchungsdatum }}
      hash={`buchung-${v.buchungId}`}
    >
      {`${herkunft} · Konto\u00a0${v.konto}`}
    </Link>
  );
}
