import { ZellenName } from "./-beleg-positionen-zellen.tsx";
import { formatDecimal, formatEuro, privatZulaessig, type Prozent } from "@haben/core";
import { flushSync } from "react-dom";
import { Icon } from "../../../components/Icon.tsx";
import type { ActionMenuItem } from "../../../components/MoreActionsMenu.tsx";
import { nextPositionKey, type PositionState } from "./-beleg-positionen.ts";
import { anteilVon, entnahme, neuerAnteil, nettoSteuer, positionVon, privatanteilMoeglich, prozentAnzeige, vorschlagText } from "./-beleg-privatanteil.ts";
import type { Detail } from "./-beleg-vorschau.tsx";
import type { DocumentFormState } from "./-beleg-zustand.ts";

/*
 * Unterzeile „davon privat“ unter einer Position (#1975, #2274; DESIGN.md, Positionen eines Belegs): Prozentfeld, die
 * Entnahme und was betrieblich bleibt. Dazu der Vorschlag aus den Firmendaten, wenn eine Kategorie mit Vorgabe gewählt
 * wird: bewusst mit „Nur betrieblich“ oder „Privatanteil 40 %“, nie still angewendet. Nur im Einzelunternehmen; in GmbH und
 * UG wäre ein Privatanteil Arbeitslohn oder verdeckte Gewinnausschüttung.
 */

/** Vorgabe der Firmendaten für eine Kategorie; 0 und fehlend heißen keine */
export function vorgabe(data: Detail, category: string): Prozent | null {
  const wert = data.privateShares[category];
  return wert && wert > 0 && wert < 100 ? wert : null;
}

/** Ob die Firma überhaupt einen Privatanteil haben kann */
export const privatErlaubt = (data: Detail) => privatZulaessig(data.rechtsform);

/** Betrag mit Währung für den betrieblichen Rest; im Betragsfeld steht er wie die Positionen ohne Zeichen */
const mitWaehrung = (f: DocumentFormState, cents: number) => (f.foreign ? `${formatDecimal(cents)}\u00a0${f.currencyCode}` : formatEuro(cents));

/** Unterzeile mit Prozentsatz anlegen; der Fokus geht in ihr Prozentfeld */
export function anteilAnlegen(f: DocumentFormState, key: number, prozent: string) {
  const anteil = neuerAnteil(key, nextPositionKey(), prozent, f.positionen.find((p) => p.key === key)?.taxRate);
  flushSync(() =>
    f.setPositionen((prev) => {
      const i = prev.findIndex((p) => p.key === key);
      return [...prev.slice(0, i + 1), anteil, ...prev.slice(i + 1)].map((p) => (p.key === key ? { ...p, vorschlag: false } : p));
    }),
  );
  f.setDirty(true);
  document.getElementById(`position-privat-${anteil.key}`)?.focus();
}

/** Der Menüpunkt „Privatanteil abspalten“; gesperrt mit Grund, wenn es schon eine Unterzeile gibt oder die Kategorie keine kennt */
export function abspaltenPunkt(f: DocumentFormState, data: Detail, p: PositionState): ActionMenuItem | null {
  if (!privatErlaubt(data)) return null;
  const schon = Boolean(anteilVon(f.positionen, p.key));
  const moeglich = privatanteilMoeglich(p.category);
  return {
    key: "privat",
    label: "Privatanteil abspalten",
    icon: "wallet",
    disabled: schon || !moeglich,
    hinweis: schon ? "Steht schon als Zeile darunter" : moeglich ? undefined : "Nicht bei Anlage oder Einfuhrumsatzsteuer",
    onSelect: () => anteilAnlegen(f, p.key, String(vorgabe(data, p.category) ?? "")),
  };
}

/**
 * Vorschlag unter einer Position, deren Kategorie gerade gewählt wurde und laut Firmendaten auch privat genutzt wird.
 * „Nur betrieblich“ blendet ihn für diese Position aus, der Fokus geht in ihren Betrag.
 */
export function PrivatVorschlag({ f, data, p }: { f: DocumentFormState; data: Detail; p: PositionState }) {
  const prozent = vorgabe(data, p.category);
  if (!p.vorschlag || prozent === null || f.readOnly || !privatErlaubt(data) || anteilVon(f.positionen, p.key) || !privatanteilMoeglich(p.category)) {
    return null;
  }
  const kategorie = data.categories.find((c) => c.value === p.category)?.label.replace(/\s*\(\d+\)$/, "") ?? p.category;
  return (
    <div className="position-vorschlag" role="group" aria-label={`Vorschlag Privatanteil ${kategorie}`}>
      <Icon name="info" size={16} />
      <span className="position-vorschlag-text">{vorschlagText(kategorie, prozent)}</span>
      <span className="position-vorschlag-knoepfe">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            f.updatePosition(p.key, { vorschlag: false });
            document.getElementById(`position-betrag-${p.key}`)?.focus();
          }}
        >
          Nur betrieblich
        </button>
        <button type="button" className="btn btn-sm" onClick={() => anteilAnlegen(f, p.key, String(prozent))}>
          Privatanteil {prozent} %
        </button>
      </span>
    </div>
  );
}

/**
 * Unterzeile „davon privat“ einer Position: Prozentfeld, Betrag der Entnahme (beide eingebbar, das zuletzt bearbeitete gilt),
 * betrieblicher Rest, „wie oben“ beim Satz und das Kreuz zum Entfernen. Eine Entnahme ohne Verweis ist eine gewöhnliche
 * Position mit der Kategorie Privatentnahme.
 */
export function AnteilZeile({ f, p, nummer, entfernen }: { f: DocumentFormState; p: PositionState; nummer: number; entfernen: () => void }) {
  const { readOnly, error, updatePosition, positionen } = f;
  const basis = f.reverseCharge ? "netto" : f.basis;
  const position = positionVon(positionen, p);
  if (!position) return null;
  const id = `position-privat-${p.key}`;
  const betragId = `position-privat-betrag-${p.key}`;
  const betragFehler = error(betragId);
  const fehler = error(id) ?? betragFehler;
  const privat = entnahme(position, p, basis);
  const anzeige = prozentAnzeige(position, p, basis, f.foreign);
  // Gilt ein Betrag ohne ganzen Prozentsatz, sagt der Hinweis, dass ein Prozentsatz ihn neu rechnet
  const hinweis = !fehler && !anzeige.ganz;
  const gesamt = nettoSteuer(position, basis);
  const brutto = basis === "brutto";
  const entnahmeBetrag = privat && (brutto ? privat.net + privat.tax : privat.net);
  const restBetrag = privat && gesamt && (brutto ? gesamt.net + gesamt.tax - privat.net - privat.tax : gesamt.net - privat.net);
  return (
    <>
      <div className="position-row position-anteil" data-position={p.key}>
        <div className="position-griff" />
        <div className="position-kategorie anteil-name">
          <span>davon privat</span>
          {restBetrag !== null && !fehler && <span className="small muted">betrieblich {mitWaehrung(f, restBetrag)}</span>}
        </div>
        <div className="position-text anteil-mitte">
          <ZellenName>Prozent</ZellenName>
          <span className="prozent-feld">
            <input
              id={id}
              className="zeilen-feld num"
              inputMode="numeric"
              autoComplete="off"
              aria-label={`Privatanteil Position ${nummer} in Prozent`}
              value={anzeige.text}
              readOnly={readOnly}
              aria-invalid={error(id) ? true : undefined}
              aria-describedby={error(id) ? `${id}-fehler` : hinweis ? `${id}-hinweis` : undefined}
              onChange={(e) => updatePosition(p.key, { prozent: e.target.value })}
            />
            <span aria-hidden="true">%</span>
          </span>
        </div>
        <div className="position-betrag anteil-betrag">
          <ZellenName>Privat {brutto ? "brutto" : "netto"}</ZellenName>
          <input
            id={betragId}
            className="zeilen-feld num"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Privatanteil Position ${nummer} ${brutto ? "brutto" : "netto"}${f.foreign ? ` in ${f.currencyCode}` : " in Euro"}`}
            value={p.privatBetrag ?? (entnahmeBetrag !== null && !fehler ? formatDecimal(entnahmeBetrag) : "")}
            readOnly={readOnly}
            aria-invalid={betragFehler ? true : undefined}
            aria-describedby={betragFehler ? `${id}-fehler` : hinweis ? `${id}-hinweis` : undefined}
            onChange={(e) => updatePosition(p.key, { privatBetrag: e.target.value })}
          />
        </div>
        <div className="position-satz small muted">wie oben</div>
        <div className="position-aktionen">
          {!readOnly && (
            <button type="button" className="btn btn-ghost btn-icon" aria-label={`Privatanteil Position ${nummer} entfernen`} onClick={entfernen}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </div>
      {(fehler || hinweis) && (
        <div className="position-meldungen anteil-meldungen">
          {fehler ? (
            <span id={`${id}-fehler`} className="field-error">
              {fehler}
            </span>
          ) : (
            <span id={`${id}-hinweis`} className="field-hint">
              Gilt als Betrag, kein ganzer Prozentsatz. Ein Prozentsatz rechnet ihn neu.
            </span>
          )}
        </div>
      )}
    </>
  );
}
