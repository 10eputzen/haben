import { useRouterState } from "@tanstack/react-router";
import { Fragment, useEffect, useId, useState } from "react";
import { IM_FELD, istUebersichtTaste, type KuerzelGruppe, kuerzelFuer } from "../lib/tastenkuerzel.ts";
import { isDialogOpen } from "./ConfirmDialog.tsx";
import { FormDialog } from "./FormDialog.tsx";
import { Kuerzel } from "./Kuerzel.tsx";

const EREIGNIS = "haben:tastenkuerzel";

/** Öffnet die Übersicht von außen, etwa aus der Schnellsuche; der Fokus kehrt beim Schließen dorthin zurück, wo er vorher stand */
export function zeigeTastenkuerzel() {
  window.dispatchEvent(new Event(EREIGNIS));
}

/**
 * Übersicht der Tastenkürzel (#2453): `?` außerhalb von Eingabefeldern oder „Tastenkürzel anzeigen“ in der Suche öffnet
 * sie. Oben stehen die Kürzel der aktuellen Seite, darunter die allgemeinen und die der Textfelder, alle aus `lib/tastenkuerzel.ts`. Der modale
 * Dialog hält den Fokus, `Esc` und „Schließen“ beenden ihn, der Browser gibt den Fokus dem Element zurück, das ihn vorher hatte.
 */
export function TastenkuerzelDialog() {
  const [offen, setOffen] = useState(false);
  const pfad = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    const oeffnen = () => setOffen(true);
    function taste(event: KeyboardEvent) {
      if (event.defaultPrevented || !istUebersichtTaste(event) || isDialogOpen()) return;
      event.preventDefault();
      oeffnen();
    }
    window.addEventListener("keydown", taste);
    window.addEventListener(EREIGNIS, oeffnen);
    return () => {
      window.removeEventListener("keydown", taste);
      window.removeEventListener(EREIGNIS, oeffnen);
    };
  }, []);

  const gruppen = kuerzelFuer(pfad);
  // Nur die Kürzel im Feld nennen, die hier auch gezeigt werden: Buchen gibt es nur auf der Belegseite
  const imFeld = IM_FELD.filter((tasten) => gruppen.some((gruppe) => gruppe.kuerzel.some((kuerzel) => kuerzel.tasten.includes(tasten))));

  return (
    <FormDialog open={offen} title="Tastenkürzel" onClose={() => setOffen(false)}>
      <form method="dialog" className="tastenkuerzel">
        {gruppen.map((gruppe) => (
          <KuerzelAbschnitt key={gruppe.titel} gruppe={gruppe} />
        ))}
        <p className="small muted">
          Im Eingabefeld {imFeld.length > 1 ? "wirken" : "wirkt"} außer fett, kursiv und unterstrichen nur{" "}
          {imFeld.map((tasten, index) => (
            <Fragment key={tasten.join("+")}>
              {index > 0 && " und "}
              <Kuerzel tasten={tasten} />
            </Fragment>
          ))}
          .
        </p>
        <div className="actions">
          <button type="submit" className="btn">
            Schließen
          </button>
        </div>
      </form>
    </FormDialog>
  );
}

function KuerzelAbschnitt({ gruppe }: { gruppe: KuerzelGruppe }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>{gruppe.titel}</h3>
      <dl>
        {gruppe.kuerzel.map((kuerzel) => (
          <div key={kuerzel.text}>
            <dt>
              {kuerzel.tasten.map((tasten, index) => (
                <Fragment key={tasten.join("+")}>
                  {index > 0 && " oder "}
                  <Kuerzel tasten={tasten} />
                </Fragment>
              ))}
            </dt>
            <dd>{kuerzel.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
