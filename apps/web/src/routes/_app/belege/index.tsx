import { formatEuro } from "@haben/core";
import { ErrorBanner } from "../../../components/ErrorBanner.tsx";
import { Link, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/mini";
import { DocumentStatus, SOURCE_LABEL } from "../../../components/DocumentStatus.tsx";
import { Status } from "../../../components/Status.tsx";
import { DocumentUpload } from "../../../components/DocumentUpload.tsx";
import { BelegFilterChips, BelegeLeer, filterName } from "../../../components/BelegeFilter.tsx";
import { Field } from "../../../components/Field.tsx";
import {
  BELEG_FILTER,
  BELEG_SPALTEN,
  BELEG_SUCHE_HOECHSTENS,
  RICHTUNGEN,
  belegSucheSenden,
  kategorieText,
  lieferantText,
  sucheBelege,
  type BelegSpalte,
} from "../../../lib/belegliste.ts";
import { suchziel } from "../../../lib/suchziel.ts";
import { formatDate, formatDateTime } from "../../../lib/format.ts";
import { menueGruppe } from "../../../lib/menue-gruppe.ts";
import { useTextTreffer } from "../../../lib/use-text-treffer.ts";
import { neuParam, useNeuAusAdresse } from "../../../lib/use-neu-aus-adresse.ts";
import { getDocumentTextHits, getDocuments } from "../../../server/functions/documents.ts";
import { auslesungAktiv } from "./-auslesung-aktiv.ts";
import { AuslesungLeiste, BelegMarkierung, useAuslesung } from "./-belege-auslesung.tsx";

export const Route = createFileRoute("/_app/belege/")({
  validateSearch: z.object({
    suche: z.optional(z.string()),
    /** „Zu prüfen“ oder „Gebucht“; ohne Angabe alle Belege, wie „Alle“ in der Bank */
    status: z.optional(z.enum(BELEG_FILTER)),
    /** Spaltenkopf sortiert; der Zustand steht im Link, damit er sich teilen lässt (#1112) */
    sort: z.optional(z.enum(BELEG_SPALTEN)),
    dir: z.optional(z.enum(RICHTUNGEN)),
    /** „Beleg hochladen“ aus der Schnellsuche (#1052): Fokus auf „Dateien auswählen“ */
    neu: neuParam,
  }),
  // Filter, Suche und Sortierung wendet der Server an und schickt höchstens die Grenze an Zeilen (#2118)
  loaderDeps: ({ search: { status, suche, sort, dir } }) => ({ status, suche, sort, dir }),
  loader: ({ deps }) => getDocuments({ data: deps }),
  head: () => ({ meta: [{ title: "Belege · Haben" }] }),
  component: DocumentsPage,
});

const richtungText = (dir: "auf" | "ab") => (dir === "ab" ? "absteigend" : "aufsteigend");

const ladeTextTreffer = (suche: string) => getDocumentTextHits({ data: { suche } });

/**
 * Suchfeld der Liste. Hat der Server alle Treffer ohne Suche geschickt, sucht die Seite wie bisher sofort im Browser. Sonst
 * kommt die Suche nach einer kurzen Pause in die Adresse, und der Server sucht über alle Belege (#2118).
 */
function useBelegSuche(suche: string | undefined, imBrowser: boolean) {
  const navigate = Route.useNavigate();
  // Die Suche der Adresse, zu der der Router gerade geht: Das eigene Senden steht dort sofort, auch solange der Server sucht
  const ziel = useRouterState({ select: (state) => suchziel(state, suche ?? "") });
  const [entwurf, setEntwurf] = useState<string | null>(null);
  // Ändert sich die Adresse, gilt sie: Nach dem eigenen Senden steht dort ohnehin der Entwurf, sonst kam sie etwa aus der Schnellsuche
  const [bisherigesZiel, setBisherigesZiel] = useState(ziel);
  if (ziel !== bisherigesZiel) {
    setBisherigesZiel(ziel);
    setEntwurf(null);
  }
  const senden = belegSucheSenden(entwurf, ziel, imBrowser);
  useEffect(() => {
    if (senden === null) return;
    const timer = setTimeout(() => void navigate({ search: (prev) => ({ ...prev, suche: senden || undefined }), replace: true }), 300);
    return () => clearTimeout(timer);
  }, [senden, navigate]);
  return [entwurf ?? ziel, setEntwurf] as const;
}

function DocumentsPage() {
  const { documents, anzahl, suche: geladeneSuche, aiAvailable, inbox, queue } = Route.useLoaderData();
  const { user, kontenrahmen } = Route.useRouteContext();
  const inhaber = user.role === "inhaber";
  const router = useRouter();
  const { suche, status: filter } = Route.useSearch();
  const hochladen = useRef<HTMLButtonElement>(null);
  useNeuAusAdresse(() => hochladen.current?.focus());
  // Alle Treffer des Filters sind da: Die Suche filtert sie sofort im Browser, mit derselben Funktion wie der Server
  const imBrowser = !geladeneSuche.trim() && documents.length === anzahl.treffer;
  const [query, setQuery] = useBelegSuche(suche, imBrowser);
  // Positionsbeschreibung und Notiz kennt nur der Server (#2075); sucht er selbst, sind sie in seinen Treffern
  const nachText = useTextTreffer(imBrowser ? query : "", ladeTextTreffer, documents);
  const shown = imBrowser ? sucheBelege(documents, query, nachText) : documents;
  // Spaltenkopf sortiert: erster Klick absteigend, derselbe Kopf nochmal dreht die Richtung (#1112). Ohne gewählte Spalte
  // bleibt die Reihenfolge von listDocuments: zuletzt hochgeladen zuerst (#1735), wie die Navigation am Beleg.
  const { sort, dir = "ab" } = Route.useSearch();
  const kopf = (feld: BelegSpalte, text: string, klasse = "sort-head") => {
    const aktiv = sort === feld;
    const naechste: "auf" | "ab" = aktiv && dir === "ab" ? "auf" : "ab";
    return (
      <Link
        to="/belege"
        search={(prev: Record<string, unknown>) => ({ ...prev, sort: feld, dir: naechste }) as { sort: typeof feld; dir: "auf" | "ab" }}
        className={aktiv ? `${klasse} aktiv` : klasse}
      >
        {text}
        {aktiv && <span aria-hidden="true">{dir === "ab" ? " \u2193" : " \u2191"}</span>}
        {/* Die Richtung im Namen des Links wie in BankSortierKopf, aber ohne aria-label: Das träfe in getByLabel auch
            die gleichnamigen Formularfelder (#1113) */}
        <span className="visually-hidden">{` ${richtungText(naechste)} sortieren${aktiv ? `, zurzeit ${richtungText(dir)} sortiert` : ""}`}</span>
      </Link>
    );
  };
  const running = auslesungAktiv(queue, documents);
  const open = anzahl.offen;
  // Neu auslesen in der Reihenfolge, die die Liste gerade zeigt (#1735)
  const auslesung = useAuslesung(shown);
  const markieren = inhaber && aiAvailable;

  // Solange die KI liest oder Belege warten, die Liste regelmäßig auffrischen
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void router.invalidate(), 3000);
    return () => clearInterval(timer);
  }, [running, router]);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{menueGruppe("/belege", inhaber)}</div>
          <h1>Belege</h1>
        </div>
        {open > 0 && (
          <Status tone="warn" emphasis="notice">
            {open} zu prüfen
          </Status>
        )}
      </div>
      <p className="muted small" style={{ margin: 0, maxWidth: 760 }}>
        Hier stehen Eingangsrechnungen und Quittungen, von der Prüfung bis zur Buchung.
      </p>
      {inhaber && <DocumentUpload aiAvailable={aiAvailable} knopfRef={hochladen} />}
      {inbox ? (
        <p className="small muted" style={{ margin: 0, overflowWrap: "anywhere" }}>
          Belege per E-Mail: Anhänge an {inbox.username}
          {inbox.folder !== "INBOX" ? ` (Ordner ${inbox.folder})` : ""} landen stündlich hier
          {inbox.lastRunAt ? `, zuletzt abgerufen ${formatDateTime(inbox.lastRunAt)}` : ""}.
        </p>
      ) : null}
      {inbox?.lastError && (
        <ErrorBanner title="Belege per E-Mail" detail={inbox.lastError}>
          Prüfe das Postfach in den{" "}
          <Link to="/einstellungen" search={{ bereich: "email" }}>
            Einstellungen
          </Link>
          .
        </ErrorBanner>
      )}
      {inbox || !inhaber || anzahl.alle === 0 ? null : (
        <p className="small muted" style={{ margin: 0 }}>
          Rechnungen per E-Mail? Mit einem{" "}
          <Link to="/einstellungen" search={{ bereich: "email" }}>
            Postfach für Belege
          </Link>{" "}
          holt Haben die Anhänge selbst ab.
        </p>
      )}
      {anzahl.alle > 0 && (
        <div className="filter-row" style={{ marginBottom: 0, alignItems: "center" }}>
          <Field label="Belege durchsuchen" hideLabel style={{ flex: "1 1 260px", maxWidth: 420 }}>
            {(control) => (
              <input
                {...control}
                type="search"
                value={query}
                maxLength={BELEG_SUCHE_HOECHSTENS}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Suchen: Lieferant, Belegnummer, Datei, Text oder Betrag"
              />
            )}
          </Field>
          <BelegFilterChips openCount={open} />
          {/* Ohne gewählte Spalte trägt kein Kopf einen Pfeil: der Satz nennt die Reihenfolge (#2117) */}
          {!sort && (
            <p className="muted small" style={{ margin: 0 }}>
              Zuletzt hochgeladen zuerst
            </p>
          )}
        </div>
      )}
      {markieren && <AuslesungLeiste queue={queue} a={auslesung} />}
      <section className="card" aria-label="Belegliste">
        {anzahl.alle === 0 ? (
          <BelegeLeer filter={undefined} inhaber={inhaber} hatPostfach={Boolean(inbox)} />
        ) : anzahl.gefiltert === 0 ? (
          <BelegeLeer filter={filter} inhaber={inhaber} hatPostfach={Boolean(inbox)} />
        ) : shown.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Kein Beleg passt zu „{imBrowser ? query : geladeneSuche}“{filter ? ` unter „${filterName(filter)}“` : ""}.
          </p>
        ) : (
          <div className="table">
            <div className="table-row head document-cols">
              {kopf("datum", "Datum")}
              {kopf("lieferant", "Lieferant")}
              {kopf("kategorie", "Kategorie")}
              {kopf("brutto", "Brutto", "sort-head num")}
              {kopf("status", "Status")}
            </div>
            {shown.map((doc) => (
              <div key={doc.id} className="doc-wrap">
                {markieren && <BelegMarkierung id={doc.id} a={auslesung} label={lieferantText(doc)} />}
                <Link to="/belege/$id" params={{ id: doc.id }} className="table-row document-cols">
                  <div className="muted small">{doc.documentDate ? formatDate(doc.documentDate) : "–"}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                    <span className="ellipsis">{lieferantText(doc)}</span>
                    <span className="small muted ellipsis">
                      {doc.invoiceNumber || doc.filename}
                      {doc.recurringDocumentId ? " · Dauerbeleg" : doc.extractedBy ? ` · ${SOURCE_LABEL[doc.extractedBy]}` : ""}
                    </span>
                  </div>
                  <div className="small">
                    {kategorieText(doc, kontenrahmen)}
                    {doc.ownAccount && <div className="muted">{doc.ownAccount}</div>}
                  </div>
                  <div className="num">{doc.gross ? formatEuro(doc.gross) : "–"}</div>
                  <div>
                    <DocumentStatus
                      status={doc.status}
                      extractionStatus={doc.extractionStatus}
                      cancelled={doc.cancelledOn !== null}
                      cancelledOn={doc.cancelledOn}
                      lockedAt={doc.lockedAt}
                      uploadedAt={doc.uploadedAt}
                    />
                  </div>
                </Link>
              </div>
            ))}
          </div>
        )}
        {shown.length > 0 && documents.length < anzahl.treffer && (
          <p className="muted small" style={{ margin: "12px 0 0" }}>
            Angezeigt sind die ersten {documents.length} von {anzahl.treffer.toLocaleString("de-DE")} Belegen. Suche und Filter finden auch die übrigen.
          </p>
        )}
      </section>
    </>
  );
}
