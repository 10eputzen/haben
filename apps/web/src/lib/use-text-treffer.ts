import { useEffect, useState } from "react";
import { istVolltextSuche } from "./volltext.ts";

const KEINE: ReadonlySet<string> = new Set();

/**
 * Ids der Einträge, die nur der Server über Positionen oder Texte findet (#2075), für Listen, die sonst im Browser
 * suchen. Fragt nach einer kurzen Pause und nur bei Texteingaben ab drei Zeichen; bis zur Antwort, und wenn die Anfrage
 * scheitert, bleibt es bei den Treffern im Browser. `laden` muss stabil sein (eine Funktion außerhalb der Komponente).
 * `stand` sind die Daten der Liste: Lädt die Seite sie neu (etwa alle drei Sekunden während der KI-Auslesung), fragt der
 * Hook bei gleicher Eingabe noch einmal und zeigt bis zur Antwort die bisherigen Treffer.
 */
export function useTextTreffer(query: string, laden: (suche: string) => Promise<string[]>, stand: unknown): ReadonlySet<string> {
  const suche = query.trim();
  const aktiv = istVolltextSuche(suche);
  const [treffer, setTreffer] = useState<{ suche: string; ids: ReadonlySet<string> } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stand` löst die neue Anfrage aus, gelesen wird er nicht
  useEffect(() => {
    if (!aktiv) return;
    let gilt = true;
    const timer = setTimeout(() => {
      laden(suche)
        .then((ids) => {
          if (gilt) setTreffer({ suche, ids: new Set(ids) });
        })
        .catch(() => {
          // Die Liste zeigt weiter, was im Browser passt
        });
    }, 300);
    return () => {
      gilt = false;
      clearTimeout(timer);
    };
  }, [suche, aktiv, laden, stand]);
  return aktiv && treffer?.suche === suche ? treffer.ids : KEINE;
}
