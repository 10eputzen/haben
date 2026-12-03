import { formatEuro } from "@haben/core";
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/mini";
import { DocumentCancellation } from "../../../components/DocumentCancellation.tsx";
import { type DuplikatZiel, useBelegDuplizieren } from "../../../components/BelegDuplizieren.tsx";
import { BelegVerrechnung } from "../../../components/BelegVerrechnung.tsx";
import { BelegVorschau } from "../../../components/BelegVorschau.tsx";
import { PreviewLayout, useDocumentPreview } from "../../../components/DocumentPreview.tsx";
import { IbanCheck } from "../../../components/IbanCheck.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { formatDate, formatDateTime } from "../../../lib/format.ts";
import { FILE_PREVIEW } from "../../../lib/vorschau.ts";
import { getDocumentDetail } from "../../../server/functions/documents.ts";
import { ConfirmDialog, INPUT_SELECTOR, isDialogOpen } from "../../../components/ConfirmDialog.tsx";
import type { BelegFormApi } from "./-beleg-aktionen.tsx";
import { DocumentForm } from "./-beleg-formular.tsx";
import { BelegActionBar, BelegHead, type BelegHeadState } from "./-beleg-head.tsx";
import { BelegGirocode } from "./-beleg-girocode.tsx";
import { BelegZahlungen } from "./-beleg-zahlungen.tsx";
import type { Detail } from "./-beleg-vorschau.tsx";

export const Route = createFileRoute("/_app/belege/$id")({
  /** geprueft: nach dem Buchen war kein Beleg mehr „Zu prüfen“; dupliziert und vorhanden: nach „Beleg duplizieren“ */
  validateSearch: z.object({ geprueft: z.optional(z.boolean()), dupliziert: z.optional(z.string()), vorhanden: z.optional(z.boolean()) }),
  loader: ({ params }) => getDocumentDetail({ data: params.id }),
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.document.supplierName || "Beleg"} · Haben` }],
  }),
  component: DocumentPage,
});

function DocumentPage() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const { geprueft, ...duplikat } = Route.useSearch();
  const rolle = Route.useRouteContext().user.role;
  const inhaber = rolle === "inhaber";
  const { document: doc, navigation } = data;
  const running = doc.extractionStatus === "laeuft" || doc.extractionStatus === "wartet";
  // Das Formular meldet ungespeicherte Änderungen
  const [dirty, setDirty] = useState(false);
  // Ungespeicherte Änderungen: erst nachfragen, der Dialog wechselt und verwirft sie
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Speichert, bucht oder liest das Formular gerade: die Knöpfe im Kopf warten
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!running || dirty) return;
    const timer = setInterval(() => void router.invalidate(), 2500);
    return () => clearInterval(timer);
  }, [running, dirty, router]);

  const leaveTo = (id: string, ziel?: DuplikatZiel) =>
    void (id === "liste" ? navigate({ to: "/belege" }) : navigate({ to: "/belege/$id", params: { id }, search: ziel }));

  /** Zu einem anderen Beleg oder ("liste") zurück zur Liste; bei ungespeicherten Änderungen erst nachfragen */
  function go(id: string | null) {
    if (!id) return;
    if (dirty) setPendingId(id);
    else leaveTo(id);
  }
  const duplizieren = useBelegDuplizieren(data, duplikat, dirty, leaveTo);
  useBelegWechsel(navigation, go);
  // Der Beleg steht links neben dem Formular wie die Vorschau im Rechnungseditor, mit eigener Wahl je Gerät (#1975)
  const preview = useDocumentPreview(FILE_PREVIEW);
  const api = useRef<BelegFormApi>(null);
  const headState: BelegHeadState = { inhaber, dirty, busy, api, duplizieren };

  return (
    <>
      <BelegHead data={data} headState={headState} preview={preview} go={go} />
      {duplizieren.hinweise}
      <ConfirmDialog
        open={pendingId !== null}
        title="Ohne Speichern wechseln?"
        confirmLabel="Ohne Speichern wechseln"
        danger
        onConfirm={() => pendingId && leaveTo(pendingId)}
        onClose={() => setPendingId(null)}
      >
        <p>Der Beleg hat ungespeicherte Änderungen. Beim Wechsel gehen sie verloren.</p>
      </ConfirmDialog>
      <BelegMeldungen data={data} inhaber={inhaber} geprueft={Boolean(geprueft)} />
      <PreviewLayout
        preview={preview}
        file
        label="Beleg"
        caption={doc.filename}
        openHref={doc.mimeType === "application/pdf" ? `/api/beleg/${doc.id}` : undefined}
        sheet={<BelegVorschau beleg={doc} />}
      >
        <div className="stack">
          {/* Offener Beleg über die Bank: GiroCode zum Überweisen, oben, damit er auf dem Handy ohne Scrollen erreichbar ist (#1967) */}
          {data.girocode && <BelegGirocode code={data.girocode} contactId={doc.supplierContactId} />}
          {/* key: nach dem Auslesen oder Speichern mit den neuen Werten aufsetzen, mit Millisekunden auch in derselben Sekunde (#1824).
              Kopf und Beleg bleiben stehen, sonst lüde das PDF bei jedem Speichern neu */}
          <DocumentForm key={doc.updatedAt.toISOString()} data={data} inhaber={inhaber} api={api} onDirtyChange={setDirty} onBusyChange={setBusy} />
          <BelegZahlungen payments={data.payments} rolle={rolle} />
          {/* Außerhalb des Formulars: Enter im Feld „Grund“ speichert nicht */}
          {inhaber && <DocumentCancellation data={data} />}
          <BelegVerrechnung documentId={doc.id} supplier={doc.supplierName} readOnly={!inhaber} />
        </div>
      </PreviewLayout>
      <BelegActionBar data={data} headState={headState} preview={preview} />
    </>
  );
}

/** Hinweise über dem Beleg: erzeugte Überweisungen, abweichende IBAN und „Alle Belege geprüft“ nach dem Buchen */
function BelegMeldungen({ data, inhaber, geprueft }: { data: Detail; inhaber: boolean; geprueft: boolean }) {
  const doc = data.document;
  return (
    <>
      {data.sepaTransfers.map((t) => (
        // Eine Auskunft, keine Warnung: Es fehlt nichts, bis der Bankabgleich die Abbuchung zuordnet
        <div key={t.endToEndId} className="banner banner-info" role="status">
          <Icon name="bank" />
          <span>
            Überweisung erzeugt am {formatDateTime(t.createdAt)}: {formatEuro(t.amount)}
            {t.skonto > 0 ? ` nach ${formatEuro(t.skonto)} Skonto` : ""}, Ausführung {formatDate(t.executionDate)}, Referenz {t.endToEndId}. Bezahlt ist der
            Beleg, sobald der <Link to="/bank">Bankabgleich</Link> die Abbuchung zuordnet.
          </span>
        </div>
      ))}
      <IbanCheck
        documentId={doc.id}
        check={data.ibanCheck}
        canDecide={inhaber && doc.lockedAt !== null}
        booked={doc.lockedAt !== null}
        hasContact={doc.supplierContactId !== null}
      />
      {geprueft && doc.status === "gebucht" && (
        <div className="banner banner-ok" role="status">
          <Icon name="check" />
          <span>
            Alle Belege geprüft: Es ist keiner mehr offen. <Link to="/belege">Zur Liste</Link>
          </span>
        </div>
      )}
    </>
  );
}

/** Tastatur und Wischen wechseln den Beleg; go fragt bei ungespeicherten Änderungen erst nach */
function useBelegWechsel(navigation: { previousId: string | null; nextId: string | null }, go: (id: string | null) => void) {
  // J/K bzw. Pfeiltasten springen zum nächsten bzw. vorigen Beleg, wie im Bankabgleich
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      // defaultPrevented: Esc hat schon ein Menü geschlossen (`⋯` im Kopf, Vorschau), das führt nicht zur Liste; im offenen
      // Menü gehören auch die übrigen Tasten ihm, Pfeil links/rechts wechselt dort nicht den Beleg
      const inMenu = target.closest('[role="menu"]');
      if (event.defaultPrevented || inMenu || isDialogOpen() || target.closest(INPUT_SELECTOR) || event.metaKey || event.ctrlKey || event.altKey) return;
      const id =
        event.key === "j" || event.key === "ArrowRight"
          ? navigation.nextId
          : event.key === "k" || event.key === "ArrowLeft"
            ? navigation.previousId
            : event.key === "Escape"
              ? "liste"
              : null;
      if (!id) return;
      event.preventDefault();
      go(id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Auf dem Handy: nach links wischen zum nächsten, nach rechts zum vorigen Beleg (nicht in Eingabefeldern, nicht beim Scrollen)
  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    function onStart(event: TouchEvent) {
      const target = event.target as HTMLElement;
      const touch = event.touches[0];
      start = event.touches.length === 1 && touch && !isDialogOpen() && !target.closest(INPUT_SELECTOR) ? { x: touch.clientX, y: touch.clientY } : null;
    }
    function onEnd(event: TouchEvent) {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      start = null;
      if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) / 2) return;
      go(dx < 0 ? navigation.nextId : navigation.previousId);
    }
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchend", onEnd);
    };
  });
}
