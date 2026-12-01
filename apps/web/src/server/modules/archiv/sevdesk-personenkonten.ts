import { PERSONENKONTO_LABEL, personenkontoProblem } from "@haben/core";
import { mapSevPersonenkonten, SevdeskApiError, type SevAccountingContact, type SevdeskClient } from "@haben/import";
import { and, eq, isNull } from "drizzle-orm";
import { withActor } from "../../db/actor.ts";
import { schema } from "../../db/index.ts";
import type { LexofficeImportProgress } from "../../db/schema.ts";
import { personenkontoBelegtVon } from "../stammdaten/index.ts";
import { progressMessage } from "./umzug-gemeinsam.ts";

/*
 * DATEV-Personenkonten aus sevDesk an die übernommenen Kontakte (#472): Debitor und Kreditor wie in sevDesk, damit ein
 * DATEV-Export aus Haben zum alten Stand passt. Haben setzt eine Nummer nur, wo der Kontakt noch keine hat und keine andere
 * Stelle sie belegt (anderer Kontakt, früherer Stand eines Kontakts, schon exportiert); sonst bleibt alles, wie es ist, und
 * der Abruf nennt den Fall.
 */

export async function importSevdeskPersonenkonten(actor: string, client: SevdeskClient, progress: LexofficeImportProgress, signal: AbortSignal): Promise<void> {
  try {
    const entries: SevAccountingContact[] = [];
    for await (const e of client.accountingContacts()) entries.push(e);
    const { konten, ohneKontakt } = mapSevPersonenkonten(entries);
    const counts = { uebernommen: 0, vorhanden: 0, abweichend: 0, ohneKontakt: ohneKontakt.length, nichtInHaben: 0 };
    await withActor(actor, async (tx) => {
      // Wie bei der Vergabe (personenkonten-vergabe.ts): gleichzeitige Vergaben hintereinander
      await tx.select({ id: schema.company.id }).from(schema.company).where(eq(schema.company.id, 1)).for("update");
      for (const konto of konten) {
        const [contact] = await tx
          .select({ id: schema.contacts.id, name: schema.contacts.name, debitorNr: schema.contacts.debitorNr, kreditorNr: schema.contacts.kreditorNr })
          .from(schema.contacts)
          .where(eq(schema.contacts.sevdeskId, konto.sevdeskId))
          // Die Zeile bis zum Schreiben sperren: Eine Nummer, die jemand gleichzeitig von Hand vergibt, ginge sonst verloren
          .for("update");
        if (!contact) {
          // Ansprechpartner und Kontakte, die der Umzug nicht übernimmt
          counts.nichtInHaben += 1;
          continue;
        }
        for (const rolle of ["debitor", "kreditor"] as const) {
          const nr = konto[rolle];
          if (nr === null) continue;
          const label = PERSONENKONTO_LABEL[rolle];
          const current = rolle === "debitor" ? contact.debitorNr : contact.kreditorNr;
          const hinweis = (message: string) => {
            counts.abweichend += 1;
            progress.failed.push({ lexofficeId: `personenkonto/${konto.sevdeskId}/${rolle}`, number: contact.name, message });
          };
          if (current === nr) counts.vorhanden += 1;
          else if (current !== null) hinweis(`${label} ${nr} aus sevDesk nicht übernommen: Der Kontakt hat in Haben schon ${current}.`);
          else if (personenkontoProblem(rolle, nr)) hinweis(`${label} ${nr} aus sevDesk nicht übernommen: ${personenkontoProblem(rolle, nr)}.`);
          else {
            const andere = await personenkontoBelegtVon(tx, rolle, nr, contact.id);
            if (andere) hinweis(`${label} ${nr} aus sevDesk nicht übernommen: Die Nummer gehört in Haben zu ${andere}.`);
            else {
              const column = rolle === "debitor" ? schema.contacts.debitorNr : schema.contacts.kreditorNr;
              const gesetzt = await tx
                .update(schema.contacts)
                .set(rolle === "debitor" ? { debitorNr: nr } : { kreditorNr: nr })
                .where(and(eq(schema.contacts.id, contact.id), isNull(column)))
                .returning({ id: schema.contacts.id });
              if (gesetzt.length > 0) counts.uebernommen += 1;
              else hinweis(`${label} ${nr} aus sevDesk nicht übernommen: Der Kontakt hat inzwischen eine andere Nummer.`);
            }
          }
        }
      }
    });
    // Nummern gelöschter Kontakte hält Haben nicht frei; der Hinweis nennt sie für den Abgleich mit der Steuerberatung
    const alt = ohneKontakt.flatMap((o) => [o.debitor, o.kreditor].flatMap((nr) => (nr === null ? [] : [`${nr}${o.name ? ` (${o.name})` : ""}`])));
    if (alt.length > 0) {
      progress.failed.push({
        lexofficeId: "personenkonten/geloescht",
        number: "Debitoren und Kreditoren",
        message: `In sevDesk an gelöschten Kontakten, in Haben nicht freigehalten: ${alt.join(", ")}. Vergibt Haben eine davon neu, prüfe das mit der Steuerberatung.`,
      });
    }
    progress.sevdeskPersonenkonten = counts;
  } catch (error) {
    if (signal.aborted || (error instanceof SevdeskApiError && (error.status === 401 || error.status === 403))) throw error;
    // Kennt sevDesk den Endpunkt nicht, fehlen die Nummern still, wie bei Einzelzahlungen und Bankumsätzen
    if (error instanceof SevdeskApiError && error.status === 404) return;
    progress.failed.push({ lexofficeId: "personenkonten", number: "Debitoren und Kreditoren", message: `Nicht abgerufen: ${progressMessage(error)}` });
  }
}
