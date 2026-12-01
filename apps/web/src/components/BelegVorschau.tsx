import { PdfVorschau } from "./PdfVorschau.tsx";

/**
 * Vorschau eines Belegs: PDF mit PdfVorschau, Bild als Bild, sonst (XML, HEIC) der Weg zur Datei. Auf der Belegseite neben
 * dem Formular und auf der Bankseite in der Vorschau unter „Zugeordnet“ (#2187)
 */
export function BelegVorschau({ beleg }: { beleg: { id: string; mimeType: string; filename: string } }) {
  const src = `/api/beleg/${beleg.id}`;
  if (beleg.mimeType === "application/pdf") {
    return <PdfVorschau src={src} title={`Beleg ${beleg.filename}`} rahmen="doc-preview" />;
  }
  if (beleg.mimeType.startsWith("image/") && beleg.mimeType !== "image/heic") {
    return <img className="doc-image" src={src} alt={`Beleg ${beleg.filename}`} />;
  }
  return (
    <section className="card">
      <p className="muted" style={{ margin: 0 }}>
        Für {beleg.mimeType === "application/xml" ? "XML-Rechnungen" : "dieses Format"} gibt es keine Vorschau.{" "}
        <a href={src} target="_blank" rel="noreferrer">
          Datei öffnen
        </a>
      </p>
    </section>
  );
}
