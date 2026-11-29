import { Link } from "@tanstack/react-router";
import { createContext, useContext } from "react";
import { AuthKarte } from "./AuthKarte.tsx";

/** true im Inhalt des App-Layouts (`_app.tsx`); außerhalb, etwa bei einer unbekannten Adresse, fehlt die Navigation */
export const ImAppLayout = createContext(false);

function Fehlerseite({ titel, text }: { titel: string; text: string }) {
  const imLayout = useContext(ImAppLayout);
  const inhalt = (
    <>
      <p className="muted">{text}</p>
      <div className="actions">
        <Link to="/" className="btn">
          Zur Übersicht
        </Link>
      </div>
    </>
  );
  // Ohne Navigation steht die Meldung in derselben Karte wie die Anmeldung, sonst klebte sie oben links am Fenster
  if (!imLayout) return <AuthKarte titel={titel}>{inhalt}</AuthKarte>;
  return (
    <div className="fehlerseite">
      <h1>{titel}</h1>
      {inhalt}
    </div>
  );
}

export function NichtGefunden() {
  return <Fehlerseite titel="Seite nicht gefunden" text="Diese Adresse gibt es nicht, oder der Datensatz wurde gelöscht." />;
}

/** Ohne die Meldung des Fehlers: Bei einer ungültigen Adresse ist sie nur das JSON der Prüfung */
export function SeitenFehler() {
  return <Fehlerseite titel="Seite konnte nicht geladen werden" text="Die Adresse ist ungültig, oder beim Laden ist ein Fehler aufgetreten." />;
}

/** Ruhige Ladeansicht für den Wechsel auf eine noch nicht geladene Seite; der Text blendet verzögert ein, damit schnelle Wechsel nicht flackern */
export function SeitenLaden() {
  return (
    <div className="seitenladen" role="status" aria-live="polite">
      <p className="muted">Seite wird geladen …</p>
    </div>
  );
}
