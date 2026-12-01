import { useRef } from "react";
import { ActionBar } from "./ActionBar.tsx";
import { PreviewButton, type DocumentPreview } from "./DocumentPreview.tsx";
import { FINALIZE_HINT, FINALIZE_HINT_ID } from "./InvoiceEditorHinweise.tsx";
import { MoreActionsMenu } from "./MoreActionsMenu.tsx";
import type { InvoiceEditorModel } from "./use-invoice-editor.ts";

// Leiste unten im Editor: Weitere Aktionen, Vorschau, Entwurf speichern und Festschreiben

export function InvoiceEditorActions({ editor, preview, onCopy }: { editor: InvoiceEditorModel; preview: DocumentPreview; onCopy: (() => void) | null }) {
  const { busy, dirty, onDraftPdf, onFinalize } = editor;
  const barPreviewBtn = useRef<HTMLButtonElement>(null);
  return (
    <ActionBar>
      <MoreActionsMenu
        items={[
          {
            key: "pdf",
            label: dirty ? "Speichern und als PDF" : "Entwurf als PDF",
            icon: "invoice",
            disabled: busy,
            onSelect: onDraftPdf,
          },
          // Am Handy ist die Leiste mit Vorschau, Speichern und Festschreiben voll; im Seitenkopf steht der Knopf
          ...(onCopy ? [{ key: "kopieren", label: "Kopieren", icon: "plus" as const, disabled: busy, onSelect: onCopy }] : []),
        ]}
      />
      {/* triggerRef bleibt der Knopf im Kopf: Anheften, Ausblenden und Schließen geben den Fokus dorthin zurück, und
          anheften lässt sich nur am Laptop. Die Überblendung am Handy merkt sich den Knopf in der Leiste als Auslöser;
          Safari fokussiert Knöpfe beim Tippen nicht, deshalb hier ausdrücklich */}
      <PreviewButton
        preview={{
          ...preview,
          triggerRef: barPreviewBtn,
          openOverlay: () => {
            barPreviewBtn.current?.focus({ preventScroll: true });
            preview.openOverlay();
          },
        }}
      />
      <button type="submit" form="invoice-form" className="btn" disabled={busy || !dirty}>
        Entwurf speichern
      </button>
      <button type="button" className="btn btn-primary" title={FINALIZE_HINT} aria-describedby={FINALIZE_HINT_ID} disabled={busy} onClick={onFinalize}>
        Festschreiben
      </button>
    </ActionBar>
  );
}
