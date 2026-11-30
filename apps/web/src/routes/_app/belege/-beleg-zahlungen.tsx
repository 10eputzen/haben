import { KeineZahlung, ZahlungZeilen } from "../../../components/Zahlungen.tsx";
import type { Detail } from "./-beleg-vorschau.tsx";

/**
 * Karte „Zahlungen“ am gebuchten Beleg (#2187), wie an der Rechnung: je Zuordnung eines Umsatzes bzw. Zeile im Kassenbuch
 * eine Zeile, auch bei Teilzahlungen. null lädt der Server für Entwürfe, Stornos und privat Bezahltes; dann fehlt die Karte
 */
export function BelegZahlungen({ payments, rolle }: { payments: Detail["payments"]; rolle: string }) {
  if (!payments) return null;
  return (
    <section className="card" aria-labelledby="beleg-zahlungen-heading">
      <h2 id="beleg-zahlungen-heading">Zahlungen</h2>
      {payments.length === 0 && <KeineZahlung rolle={rolle} />}
      <ZahlungZeilen zahlungen={payments} rolle={rolle} />
    </section>
  );
}
