import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { z } from "zod/mini";

/**
 * `?neu=1` aus einer Aktion der Schnellsuche (#1052, `lib/aktionen.ts`): Die Seite öffnet ihr Formular oder setzt den
 * Fokus auf ihren Knopf, einmal je Aufruf, auch wenn sie schon offen war. Danach nimmt sie `neu` aus der Adresse, damit
 * Neuladen oder Zurück das Formular nicht noch einmal öffnet. Ist schon ein Formular offen (`offen`), bleibt es stehen, wie
 * dann auch der Knopf „Neu …“ fehlt; Eingaben gehen so nicht verloren. Den Dateidialog öffnet nur ein Klick.
 */
export function useNeuAusAdresse(oeffnen: () => void, offen = false) {
  const neu = useLocation({ select: (location) => (location.search as { neu?: unknown }).neu === 1 });
  const navigate = useNavigate();
  const aktuell = useRef({ oeffnen, offen });
  useEffect(() => {
    aktuell.current = { oeffnen, offen };
  });
  useEffect(() => {
    if (!neu) return;
    if (!aktuell.current.offen) aktuell.current.oeffnen();
    void navigate({ to: ".", search: (prev: Record<string, unknown>) => ({ ...prev, neu: undefined }), replace: true } as never);
  }, [neu, navigate]);
}

/** Suchparameter `neu` für `validateSearch` der Seiten, die ihn annehmen; `neu=1` liest der Router als Zahl */
export const neuParam = z.optional(z.literal(1));
