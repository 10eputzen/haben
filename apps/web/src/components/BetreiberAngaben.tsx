import { type Betreiber, betreiberLinks } from "../lib/betreiber.ts";
import { Icon } from "./Icon.tsx";

/**
 * „Betrieben von <Name>“ und die Links des Betreibers einer gehosteten Instanz (#949), unten in der Navigation und auf der
 * Anmeldeseite. Jede Angabe steht für sich; ohne Angaben entsteht nichts im Dokument. Der Name bleibt reiner Text, die Links
 * öffnen wie „Dokumentation“ in einem neuen Tab. „Quellcode (AGPL)“ bleibt davon unberührt (NOTICE, AGPL § 7(b)).
 */
export function BetreiberAngaben({ betreiber, ort }: { betreiber: Betreiber | null; ort: "navigation" | "anmeldung" }) {
  if (!betreiber) return null;
  const links = betreiberLinks(betreiber);
  if (!betreiber.name && links.length === 0) return null;
  const hinweis = <span className="visually-hidden"> (öffnet in neuem Tab)</span>;
  if (ort === "navigation") {
    // Im Fuß der Navigation: Zeile in der Schrift der Version, darunter die Links wie „Dokumentation“
    return (
      <>
        {betreiber.name && <p className="nav-version">Betrieben von {betreiber.name}</p>}
        {links.map((link) => (
          <a key={link.text} href={link.url} target="_blank" rel="noreferrer" className="nav-link nav-foot-link">
            <Icon name="external" />
            {link.text}
            {hinweis}
          </a>
        ))}
      </>
    );
  }
  return (
    <div className="betreiber-anmeldung">
      {betreiber.name && <p className="muted">Betrieben von {betreiber.name}</p>}
      {links.map((link) => (
        <a key={link.text} href={link.url} target="_blank" rel="noreferrer">
          {link.text}
          {hinweis}
        </a>
      ))}
    </div>
  );
}
