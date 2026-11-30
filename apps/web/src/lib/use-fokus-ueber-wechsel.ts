import { useEffect, useRef } from "react";

/*
 * Jede Seite entsteht je Pfad-Parameter neu (`defaultRemountDeps` in router.tsx). Wechselt `Zeitraumwahl` den Parameter,
 * etwa den Zeitraum der Voranmeldung, verschwänden Auswahl und Pfeil dabei samt Fokus, und `_app.tsx` setzte ihn an den
 * Anfang des Inhalts: Wer mit den Pfeiltasten durch die Zeiträume geht, verlöre nach dem ersten Schritt die Auswahl, der
 * nächste Druck rollte die Seite. `merken` hält vor dem Wechsel fest, welches Element im Container (`data-fokus`) den
 * Fokus hatte; der gleichnamige Container auf der neuen Seite gibt ihn beim Einhängen demselben Element.
 */
let gemerkt: { name: string; teil: string } | null = null;

export function useFokusUeberWechsel<T extends HTMLElement>(name: string | undefined) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!name || gemerkt?.name !== name) return;
    const { teil } = gemerkt;
    gemerkt = null;
    ref.current?.querySelector<HTMLElement>(`[data-fokus="${teil}"]`)?.focus({ preventScroll: true });
  }, [name]);
  const merken = () => {
    const aktiv = document.activeElement;
    const teil = aktiv instanceof HTMLElement && ref.current?.contains(aktiv) ? aktiv.dataset.fokus : undefined;
    gemerkt = name && teil ? { name, teil } : null;
  };
  return { ref, merken };
}
