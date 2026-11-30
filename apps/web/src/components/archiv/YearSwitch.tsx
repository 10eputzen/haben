import { useNavigate } from "@tanstack/react-router";
import { jahrSchritt } from "../../lib/jahre.ts";
import type { ArchiveSearch } from "../../routes/_app/archiv/index.tsx";
import { JahrAuswahl, Zeitraumwahl } from "../Zeitraumwahl.tsx";

/**
 * Jahr der Ansicht über ihrer Liste: Auswahl mit den Jahren mit Daten, Pfeile zum Blättern (DESIGN.md › Seitenkopf, Jahr
 * und Zeitraum). Es gilt nur für die Ansicht, nicht für das ganze Archiv, deshalb steht es nicht im Seitenkopf. Behält
 * die übrigen Filter der Ansicht
 */
export function YearSwitch({ year, years, search }: { year: number; years: number[]; search: ArchiveSearch }) {
  const navigate = useNavigate();
  const options = [...new Set([...years, year])].sort((a, b) => b - a);
  const zurueck = jahrSchritt(year, -1);
  const vor = jahrSchritt(year, 1);
  return (
    <Zeitraumwahl
      label="Jahr wählen"
      zurueck={zurueck ? { label: zurueck.label, link: { to: "/archiv", search: { ...search, jahr: zurueck.jahr, seite: undefined } } } : null}
      vor={vor ? { label: vor.label, link: { to: "/archiv", search: { ...search, jahr: vor.jahr, seite: undefined } } } : null}
    >
      <JahrAuswahl jahr={year} jahre={options} onWahl={(jahr) => void navigate({ to: "/archiv", search: { ...search, jahr, seite: undefined } })} />
    </Zeitraumwahl>
  );
}
