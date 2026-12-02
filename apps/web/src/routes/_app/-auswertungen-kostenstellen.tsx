import { formatEuro, MONTHS } from "@haben/core";
import { Link, useNavigate } from "@tanstack/react-router";
import { Field } from "../../components/Field.tsx";
import { BuchungLink } from "../../components/Ledger.tsx";
import { ScrollTable } from "../../components/ScrollTable.tsx";
import { JahrAuswahl } from "../../components/Zeitraumwahl.tsx";
import { formatDate } from "../../lib/format.ts";
import { naheJahre } from "../../lib/jahre.ts";
import type { getKostenstellenBericht } from "../../server/functions/reports.ts";

type Bericht = Awaited<ReturnType<typeof getKostenstellenBericht>>;
type Suche = { kostenstellen: "ja"; jahr: number; monat?: number; dimension: Bericht["dimension"] };

export function KostenstellenAnsicht({ data, jahr, monat, kost, seite }: { data: Bericht; jahr: number; monat?: number; kost?: string; seite: number }) {
  const navigate = useNavigate();
  const suche: Suche = { kostenstellen: "ja", jahr, monat, dimension: data.dimension };
  const auswahl = data.gruppen.find((g) => (g.code ?? "") === kost);
  return (
    <>
      <header className="page-head">
        <div>
          <Link to="/auswertungen" search={{ jahr }}>
            Auswertungen
          </Link>
          <h1>Kostenstellen</h1>
        </div>
        <div className="actions">
          <Field label="Kostenstellenfeld" hideLabel>
            {(control) => (
              <select
                {...control}
                value={data.dimension}
                onChange={(e) => void navigate({ to: "/auswertungen", search: { ...suche, dimension: e.target.value === "kost2" ? "kost2" : "kost1" } })}
              >
                <option value="kost1">KOST1</option>
                <option value="kost2">KOST2</option>
              </select>
            )}
          </Field>
          <JahrAuswahl jahr={jahr} jahre={naheJahre(jahr)} onWahl={(neu) => void navigate({ to: "/auswertungen", search: { ...suche, jahr: neu, kost } })} />
          <Field label="Zeitraum" hideLabel>
            {(control) => (
              <select
                {...control}
                value={monat ?? ""}
                onChange={(e) => void navigate({ to: "/auswertungen", search: { ...suche, monat: Number(e.target.value) || undefined, kost } })}
              >
                <option value="">Gesamtes Jahr</option>
                {MONTHS.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </header>
      <KostenstellenSummen gruppen={data.gruppen} suche={suche} kost={kost} />
      {auswahl && kost !== undefined && <KostenstellenBuchungen data={data} name={auswahl.name} suche={suche} kost={kost} seite={seite} />}
    </>
  );
}

function KostenstellenSummen({ gruppen, suche, kost }: { gruppen: Bericht["gruppen"]; suche: Suche; kost?: string }) {
  return (
    <section className="card" aria-labelledby="kostenstellen-summen">
      <h2 id="kostenstellen-summen">Gebuchte Erlöse und Aufwendungen</h2>
      <p className="muted small">Nach Buchungsdatum, einschließlich Abschreibungen und Gegenbuchungen.</p>
      <ScrollTable className="report-table">
        <thead>
          <tr>
            <th scope="col">Kostenstelle</th>
            <th scope="col" className="amount">
              Erlöse
            </th>
            <th scope="col" className="amount">
              Aufwendungen
            </th>
          </tr>
        </thead>
        <tbody>
          {gruppen.map((g) => (
            <tr key={g.code ?? ""}>
              <td>
                <Link to="/auswertungen" search={{ ...suche, kost: g.code ?? "" }} aria-current={(g.code ?? "") === kost ? "true" : undefined}>
                  {g.code ? `${g.code} · ${g.name}` : g.name}
                </Link>
              </td>
              <td className="amount">{formatEuro(g.erloese)}</td>
              <td className="amount">{formatEuro(g.betrag)}</td>
            </tr>
          ))}
        </tbody>
      </ScrollTable>
    </section>
  );
}

function KostenstellenBuchungen({ data, name, suche, kost, seite }: { data: Bericht; name: string; suche: Suche; kost: string; seite: number }) {
  return (
    <section className="card" aria-labelledby="kostenstellen-einzelbuchungen">
      <h2 id="kostenstellen-einzelbuchungen">Buchungen · {name}</h2>
      {data.buchungen.length === 0 ? (
        <p className="muted">Keine Buchungen in diesem Zeitraum.</p>
      ) : (
        <ScrollTable className="report-table">
          <thead>
            <tr>
              <th scope="col">Datum</th>
              <th scope="col">Buchung</th>
              <th scope="col">Konto</th>
              <th scope="col" className="amount">
                Betrag
              </th>
            </tr>
          </thead>
          <tbody>
            {data.buchungen.map((b) => (
              <tr key={b.id}>
                <td>{formatDate(b.datum)}</td>
                <td>
                  <BuchungLink id={b.buchungId} date={b.datum}>
                    {b.text || "Buchung öffnen"}
                  </BuchungLink>
                </td>
                <td>{b.konto}</td>
                <td className="amount">
                  {formatEuro(b.betrag)}
                  <br />
                  <small className="muted">{b.art === "erloes" ? "Erlös" : "Aufwand"}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </ScrollTable>
      )}
      {(seite > 1 || data.weitere) && (
        <nav className="actions" aria-label="Seiten der Kostenstellenbuchungen">
          {seite > 1 && (
            <Link className="btn" to="/auswertungen" search={{ ...suche, kost, seite: seite - 1 }}>
              Zurück
            </Link>
          )}
          {data.weitere && (
            <Link className="btn" to="/auswertungen" search={{ ...suche, kost, seite: seite + 1 }}>
              Weitere Buchungen
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
