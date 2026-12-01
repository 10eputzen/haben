/** Fehler beim Zugriff auf die sevDesk-API (HTTP-Fehler, Netzwerk, unerwartete Antwort). */
export class SevdeskApiError extends Error {
  /** HTTP-Status; 0 bei Netzwerkfehlern. Bei Schemafehlern der (erfolgreiche) Status der Antwort. */
  readonly status: number;
  /** Angefragter Pfad relativ zur Basis-URL, z. B. "/Invoice/…" */
  readonly path: string;
  constructor(message: string, status: number, path: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "SevdeskApiError";
    this.status = status;
    this.path = path;
  }
}
