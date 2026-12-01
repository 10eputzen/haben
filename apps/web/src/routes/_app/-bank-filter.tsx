import { getRouteApi, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { FilterLeiste, FilterSuche, useTextInAdresse } from "../../components/ListenFilter.tsx";
import { ZeitraumPicker } from "../../components/ZeitraumPicker.tsx";
import { suchziel } from "../../lib/suchziel.ts";
import { bankStand, type Data, gezeigteKonten, umsatzZaehler } from "./-bank-daten.ts";

const bankRoute = getRouteApi("/_app/bank");

/** Längste Suche, die `getBankOverview` annimmt; länger zeigte die Seite einen Fehler */
export const UMSATZ_SUCHE_MAX = 100;

const FILTER = ["alle", "offen", "zugeordnet", "vorschlag"] as const;

/**
 * Filter über der Umsatzliste (DESIGN.md › Filter über Listen): Suche, Chips, Zeitraum (#2330) und rechts der Zähler. Sie steht in der Karte
 * der Liste unter Weg und Stand des Kontos, weil rechts daneben die Zuordnung steht. Ohne Umsätze fehlt sie.
 */
export function UmsatzFilter({ data, zeilen }: { data: Data; zeilen: number }) {
  const search = bankRoute.useSearch();
  const filter = search.filter ?? "offen";
  const konten = gezeigteKonten(data);
  const { offen, hatUmsaetze } = bankStand(konten);
  if (!hatUmsaetze) return null;
  // „Alle Konten“ zeigt die Umsätze aller Konten, etwa für „Alle anzeigen“ der Schnellsuche (#617)
  const konto = data.allAccounts ? ("alle" as const) : (data.accountId ?? undefined);
  return (
    <div className="tx-filter-zeile">
      <FilterLeiste label="Umsätze filtern" zaehler={umsatzZaehler(data, zeilen)}>
        {/* key: beim Kontowechsel leer neu aufsetzen, sonst trägt die Suche ins neue Konto */}
        <UmsatzSuche key={konto ?? ""} initial={search.suche ?? ""} />
        <UmsatzZeitraum />
        <div role="group" aria-label="Filter" className="chip-row">
          {FILTER.map((f) => (
            <Link
              key={f}
              to="/bank"
              search={{ konto, filter: f, suche: search.suche, sort: search.sort, dir: search.dir, von: search.von, bis: search.bis }}
              className={`chip${filter === f ? " active" : ""}`}
              aria-current={filter === f ? "page" : undefined}
            >
              {f === "alle" ? "Alle" : f === "offen" ? `Offen · ${offen}` : f === "zugeordnet" ? "Zugeordnet" : "Vorschlag"}
            </Link>
          ))}
        </div>
      </FilterLeiste>
    </div>
  );
}

/**
 * Suchfeld der Umsätze: Der Server sucht, die Suche kommt nach einer Pause in die Adresse. Das Feld folgt der Adresse, zu der
 * der Router gerade geht (`suchziel`), damit Getipptes nicht verschwindet, solange die Liste lädt; „Filter zurücksetzen“ und
 * „Nächsten offenen“ leeren es, auch wenn Getipptes noch auf die Pause wartet, aber nur, wenn die Adresse schon eine Suche hatte
 * (`useTextInAdresse` verwirft den Entwurf nur, wenn sich die Suche der Adresse ändert).
 */
function UmsatzSuche({ initial }: { initial: string }) {
  const navigate = useNavigate({ from: "/bank" });
  const suche = useRouterState({ select: (state) => suchziel(state, initial) });
  const [wert, setWert] = useTextInAdresse(suche, (neu) => void navigate({ search: (prev) => ({ ...prev, suche: neu, umsatz: undefined }), replace: true }));
  return (
    <FilterSuche
      label="Umsätze durchsuchen"
      placeholder="Suchen: Name, Zweck oder Betrag"
      value={wert}
      onChange={(neu) => setWert(neu.slice(0, UMSATZ_SUCHE_MAX))}
    />
  );
}

/** Zeitraum nach Buchungsdatum (#2330); der gewählte Umsatz gehört dann vielleicht nicht mehr zur Liste */
function UmsatzZeitraum() {
  const { von, bis } = bankRoute.useSearch();
  const navigate = useNavigate({ from: "/bank" });
  return (
    <ZeitraumPicker
      zeitraum={{ von, bis }}
      onChange={(z) => void navigate({ search: (prev) => ({ ...prev, von: z.von, bis: z.bis, umsatz: undefined }), resetScroll: false })}
    />
  );
}
