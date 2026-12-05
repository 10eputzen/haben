import { formatDate } from "../../../lib/format.ts";
import type { Detail } from "./-finales-angebot.tsx";

/** Festgeschriebene Auftragsbestätigungen zum Angebot (#1572), wie die Rechnungen dazu; mehrere sind erlaubt */
export function OrderConfirmationsCard({ confirmations }: { confirmations: Detail["orderConfirmations"] }) {
  return (
    <section className="card" aria-labelledby="confirmations-heading">
      <h2 id="confirmations-heading">Auftragsbestätigungen zu diesem Angebot</h2>
      {confirmations.map((confirmation) => (
        <div key={confirmation.id} className="history-row">
          <span style={{ minWidth: 0 }}>
            <a href={`/api/auftragsbestaetigung/${confirmation.id}`} target="_blank" rel="noreferrer">
              Auftragsbestätigung {confirmation.number}
            </a>
            <span className="small muted" style={{ display: "block" }}>
              {formatDate(confirmation.issueDate)}
            </span>
          </span>
        </div>
      ))}
    </section>
  );
}
