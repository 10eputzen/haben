import { PaymentPlanFields } from "./PaymentPlanFields.tsx";
import type { InvoiceEditorModel } from "./use-invoice-editor.ts";

// Karte „Zahlungsplan“ des Angebots

export function InvoiceEditorPlan({ editor }: { editor: InvoiceEditorModel }) {
  const { grossPrices, planAmounts, planInConfirmation, planRows, planTemplates, setPlanInConfirmation, setPlanRows, showsVat, touch } = editor;
  return (
    <section className="card" aria-labelledby="plan-heading">
      <h2 id="plan-heading">Zahlungsplan</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Optional: in welchen Teilen der Auftrag abgerechnet wird, etwa 30 % bei Auftragserteilung, 40 % bei Lieferung und der Rest mit der Schlussrechnung. Der
        Plan steht im Angebots-PDF; aus jeder Zeile entsteht später mit einem Klick die Abschlagsrechnung.
      </p>
      <PaymentPlanFields
        id="quote-plan"
        rows={planRows}
        onChange={touch(setPlanRows)}
        templates={planTemplates}
        amounts={planAmounts}
        priceMode={grossPrices ? "brutto" : "netto"}
        taxed={showsVat}
      />
      {planRows.length > 0 && (
        <label className="checkbox">
          <input type="checkbox" checked={planInConfirmation} onChange={(e) => touch(setPlanInConfirmation)(e.target.checked)} />
          <span>Zahlungsplan auch in der Auftragsbestätigung</span>
        </label>
      )}
    </section>
  );
}
