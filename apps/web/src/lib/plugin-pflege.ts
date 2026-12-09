import type { Pflege } from "@haben/import";
import { formatDate } from "./format.ts";

/* Satz zur Pflege eines Plugins (#2824) für Umzugsseite und Anbieterwahl */

const STAND: Record<Pflege["stand"], string> = { offiziell: "Maintainer-Team", mitwirkende: "Mitwirkende" };

/** „Gepflegt von @name (Maintainer-Team), zuletzt geprüft am 09.12.2026“ */
export function pflegeText(pflege: Pflege): string {
  return `Gepflegt von ${pflege.wer} (${STAND[pflege.stand]}), zuletzt geprüft am ${formatDate(pflege.geprueft)}`;
}
