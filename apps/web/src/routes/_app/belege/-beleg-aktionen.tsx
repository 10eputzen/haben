import { useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type Ref, useEffect, useImperativeHandle, useState, useSyncExternalStore } from "react";
import { isDialogOpen } from "../../../components/ConfirmDialog.tsx";
import { Kuerzel } from "../../../components/Kuerzel.tsx";
import type { Taste } from "../../../lib/tastatur.ts";
import { bookDocumentFn, deleteDocumentFn, reextractDocument } from "../../../server/functions/documents.ts";
import { readContinuePreference, subscribeContinuePreference, writeContinuePreference } from "./-beleg-weiter.ts";
import type { Detail } from "./-beleg-vorschau.tsx";
import type { DocumentFormState } from "./-beleg-zustand.ts";

// Buchen, Löschen und neu Auslesen eines Belegs: Abläufe und Tastenkürzel; die Knöpfe stehen im Seitenkopf (-beleg-head.tsx)

/** Bucht wie ein Klick auf „Buchen“, auch aus einem Eingabefeld */
export const BUCHEN_KUERZEL: readonly Taste[] = ["mod", "Enter"];

/** Rückfragen und Abläufe zu Buchen, Löschen und neu Auslesen */
export function useBelegAktionen(f: DocumentFormState, data: Detail) {
  const { readOnly, running, dirty, busy, run, pruefen, mitFeldfehlern, persist } = f;
  const { document: doc, navigation } = data;
  const router = useRouter();
  const navigate = useNavigate();
  const book = useServerFn(bookDocumentFn);
  const remove = useServerFn(deleteDocumentFn);
  const reextract = useServerFn(reextractDocument);
  const [confirming, setConfirming] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Nach dem Buchen zum nächsten offenen Beleg oder hierbleiben (etwa für den Bankabgleich); gemerkt im Browser
  // Der Server kennt die Wahl nicht und rendert „an“; im Browser gilt der gemerkte Wert
  const continueAfterBooking = useSyncExternalStore(subscribeContinuePreference, readContinuePreference, () => true);

  const bookNow = () => {
    void run(async () => {
      await mitFeldfehlern(async () => {
        if (dirty) await persist();
        await book({ data: doc.id });
      });
      // Weiter zum nächsten Beleg „Zu prüfen“; der gebuchte rückt in der Liste zu den gebuchten nach hinten
      if (continueAfterBooking && navigation.nextOpenId) {
        await navigate({ to: "/belege/$id", params: { id: navigation.nextOpenId } });
        return;
      }
      // Bis zum Ende neu laden: Die Felder bleiben bis zum Neuaufbau als gebuchter Beleg gesperrt (#1824)
      await router.invalidate({ sync: true });
      // Keiner mehr offen: Meldung mit Link zur Liste
      if (continueAfterBooking) await navigate({ to: "/belege/$id", params: { id: doc.id }, search: { geprueft: true }, replace: true });
    });
  };

  const deleteNow = () => {
    void run(async () => {
      await remove({ data: doc.id });
      // Weiter zum nächsten Beleg „Zu prüfen“; sind keine mehr offen, zurück zur Liste statt auf einen gebuchten
      const next = navigation.nextOpenId;
      await navigate(next ? { to: "/belege/$id", params: { id: next } } : { to: "/belege" });
    });
  };

  // Strg+Enter (Mac: ⌘+Enter) wie ein Klick auf „Buchen“, auch aus einem Eingabefeld; gebucht wird
  // erst im Dialog, nicht mit einem zweiten Strg+Enter, das den Hinweis überginge
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (readOnly || isDialogOpen()) return;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        if (!busy && !running && pruefen()) setConfirming(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onReextract = () =>
    run(async () => {
      await reextract({ data: doc.id });
      // Ebenso: gesperrt, bis die Seite mit „KI liest aus“ steht
      await router.invalidate({ sync: true });
    });

  return { confirming, setConfirming, confirmingDelete, setConfirmingDelete, continueAfterBooking, bookNow, deleteNow, onReextract };
}

/**
 * Was der Seitenkopf am Formular auslöst. Das Formular baut sich nach dem Speichern mit `key` neu auf (#1824), der Kopf
 * und der Beleg daneben nicht: Sonst lüde das PDF bei jedem Speichern neu. Speichern geht über `form="beleg-form"`.
 */
export type BelegFormApi = { book: () => void; delete: () => void; reextract: () => void };

export function useBelegFormApi(api: Ref<BelegFormApi> | undefined, f: DocumentFormState, aktionen: ReturnType<typeof useBelegAktionen>) {
  const { pruefen } = f;
  const { setConfirming, setConfirmingDelete, onReextract } = aktionen;
  useImperativeHandle(api, () => ({
    book: () => {
      // Der Knopf bleibt aktiv; fehlt etwas, springt der Fokus zum ersten Problem (useSubmitCheck)
      if (pruefen()) setConfirming(true);
    },
    delete: () => setConfirmingDelete(true),
    reextract: () => void onReextract(),
  }));
}

/** Unter dem Formular: die Wahl, nach dem Buchen weiterzugehen, und die Tastenkürzel */
export function ContinueAfterBooking({ aktionen }: { aktionen: ReturnType<typeof useBelegAktionen> }) {
  const { continueAfterBooking } = aktionen;
  return (
    <div className="stack" style={{ gap: 4 }}>
      <label className="checkbox small">
        <input type="checkbox" checked={continueAfterBooking} onChange={(e) => writeContinuePreference(e.target.checked)} />
        Nach dem Buchen zum nächsten offenen Beleg
      </label>
      <span className="small muted pointer-fine">
        Tastatur: <Kuerzel tasten={BUCHEN_KUERZEL} /> bucht, <Kuerzel tasten={["J"]} /> und <Kuerzel tasten={["K"]} /> wechseln den Beleg,{" "}
        <Kuerzel tasten={["Esc"]} /> führt zurück zur Liste.
      </span>
    </div>
  );
}
